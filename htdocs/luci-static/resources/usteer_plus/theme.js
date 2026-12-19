'require baseclass';

function cssStyle(element) {
	var win = document.defaultView || (typeof window !== 'undefined' ? window : null);
	if (!element || !win || typeof win.getComputedStyle !== 'function') return null;
	return win.getComputedStyle(element);
}

function parseCssColor(value) {
	var text = (value || '').toString().trim().toLowerCase();
	var match;

	if (!text || text === 'transparent') return null;
	if (text.charAt(0) === '#') {
		var hex = text.slice(1);
		if (hex.length === 3 || hex.length === 4) {
			hex = hex.split('').map(function(ch) { return ch + ch; }).join('');
		}
		if (hex.length === 6 || hex.length === 8) {
			return {
				r: parseInt(hex.slice(0, 2), 16),
				g: parseInt(hex.slice(2, 4), 16),
				b: parseInt(hex.slice(4, 6), 16),
				a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
			};
		}
	}

	match = text.match(/^rgba?\((.*)\)$/);
	if (!match) return null;

	var parts = match[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
	if (parts.length < 3) return null;

	function channel(part) {
		return part.indexOf('%') !== -1
			? Math.round(parseFloat(part) * 2.55)
			: parseFloat(part);
	}

	var alpha = parts[3] === undefined ? 1 : parseFloat(parts[3]);
	if (isNaN(alpha)) return null;
	return {
		r: Math.max(0, Math.min(255, channel(parts[0]))),
		g: Math.max(0, Math.min(255, channel(parts[1]))),
		b: Math.max(0, Math.min(255, channel(parts[2]))),
		a: Math.max(0, Math.min(1, alpha))
	};
}

function colorToRgb(color) {
	return 'rgb(' + Math.round(color.r) + ', ' + Math.round(color.g) + ', ' + Math.round(color.b) + ')';
}

function colorToRgba(color, alpha) {
	return 'rgba(' + Math.round(color.r) + ', ' + Math.round(color.g) + ', ' + Math.round(color.b) + ', ' +
		Math.max(0, Math.min(1, alpha)).toFixed(3) + ')';
}

function mixColors(foreground, background, amount) {
	var ratio = Math.max(0, Math.min(1, amount));
	return {
		r: foreground.r * ratio + background.r * (1 - ratio),
		g: foreground.g * ratio + background.g * (1 - ratio),
		b: foreground.b * ratio + background.b * (1 - ratio),
		a: 1
	};
}

function relativeLuminance(color) {
	function channel(value) {
		var c = value / 255;
		return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
	}
	return channel(color.r) * 0.2126 + channel(color.g) * 0.7152 + channel(color.b) * 0.0722;
}

function contrastRatio(first, second) {
	var a = relativeLuminance(first);
	var b = relativeLuminance(second);
	var light = Math.max(a, b);
	var dark = Math.min(a, b);
	return (light + 0.05) / (dark + 0.05);
}

function colorChroma(color) {
	return Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
}

function readableColor(color, background, fallback) {
	if (contrastRatio(color, background) >= 4.5) return color;
	for (var amount = 0.15; amount <= 1; amount += 0.05) {
		var adjusted = mixColors(color, fallback, amount);
		if (contrastRatio(adjusted, background) >= 4.5) return adjusted;
	}
	return fallback;
}

function readHostBackground(root, fallback) {
	var layers = [];
	var element = root && root.parentElement;
	while (element) {
		var style = cssStyle(element);
		var color = style && parseCssColor(style.backgroundColor);
		if (color && color.a > 0.01) layers.push(color);
		element = element.parentElement;
	}

	var background = fallback;
	for (var i = layers.length - 1; i >= 0; i--) {
		var layer = layers[i];
		background = layer.a < 1 ? mixColors(layer, background, layer.a) : layer;
	}
	return background;
}

function readHostText(root, fallback) {
	var element = root && root.parentElement;
	while (element) {
		var style = cssStyle(element);
		var color = style && parseCssColor(style.color);
		if (color && color.a > 0.01) return color;
		element = element.parentElement;
	}
	return fallback;
}

function readHostAccent(root, fallback, text) {
	var candidates = [];
	var body = document.body;

	if (body && document.createElement && body.appendChild) {
		var probe = document.createElement('a');
		probe.href = '#';
		probe.textContent = 'link';
		probe.style.position = 'absolute';
		probe.style.visibility = 'hidden';
		probe.style.pointerEvents = 'none';
		body.appendChild(probe);
		var probeStyle = cssStyle(probe);
		var probeColor = probeStyle && parseCssColor(probeStyle.color);
		if (body.removeChild) body.removeChild(probe);
		if (probeColor && probeColor.a > 0.01) candidates.push(probeColor);
	}

	if (document.querySelectorAll) {
		var elements = document.querySelectorAll('a, button, [role="link"], [role="button"]');
		for (var i = 0; i < elements.length; i++) {
			var candidate = elements[i];
			if (root && (candidate === root || (root.contains && root.contains(candidate)))) continue;
			var style = cssStyle(candidate);
			var color = style && parseCssColor(style.color);
			if (color && color.a > 0.01) candidates.push(color);
		}
	}

	var accent = null;
	var highestChroma = 35;
	for (var j = 0; j < candidates.length; j++) {
		var chroma = colorChroma(candidates[j]);
		if (chroma > highestChroma &&
			contrastRatio(candidates[j], text) > 1.15 &&
			contrastRatio(candidates[j], fallback) >= 1.5) {
			accent = candidates[j];
			highestChroma = chroma;
		}
	}
	return accent || fallback;
}

function emitThemeChange(root) {
	var event;
	if (typeof CustomEvent === 'function') {
		event = new CustomEvent('ustp-themechange');
	} else if (document.createEvent) {
		event = document.createEvent('Event');
		event.initEvent('ustp-themechange', false, false);
	}
	if (event && root.dispatchEvent) root.dispatchEvent(event);
}

function applyTheme(root) {
	if (!root || !root.style) return;

	var prefersDark = false;
	var win = document.defaultView || (typeof window !== 'undefined' ? window : null);
	if (win && win.matchMedia) prefersDark = win.matchMedia('(prefers-color-scheme: dark)').matches;
	var fallbackBackground = parseCssColor(prefersDark ? '#0d0e10' : '#e9ecef');
	var fallbackText = parseCssColor(prefersDark ? '#e8eaed' : '#14171a');
	var background = readHostBackground(root, fallbackBackground);
	var text = readHostText(root, fallbackText);
	var dark = relativeLuminance(background) < 0.5;
	var accentFallback = parseCssColor(dark ? '#c8f031' : '#4b6600');
	var surface = mixColors(text, background, dark ? 0.08 : 0.035);
	var surface2 = mixColors(text, background, dark ? 0.15 : 0.075);
	var accentCandidate = readableColor(readHostAccent(root, accentFallback, text), background, text);
	var accent = accentCandidate;
	var accentSoftBackground = mixColors(accent, surface, dark ? 0.16 : 0.12);
	var accentText = readableColor(accent, accentSoftBackground, text);
	var mutedCandidate = mixColors(text, background, dark ? 0.62 : 0.55);
	var muted = readableColor(mutedCandidate, surface, text);
	var successCandidate = parseCssColor(dark ? '#2dd4bf' : '#0b7f6c');
	var success = successCandidate;
	var successText = readableColor(success, mixColors(success, surface, dark ? 0.16 : 0.12), text);
	var warning = parseCssColor(dark ? '#f5b84a' : '#875000');
	var warningText = readableColor(warning, mixColors(warning, surface, dark ? 0.18 : 0.14), text);
	var danger = parseCssColor(dark ? '#ff6b6b' : '#b02525');
	var dangerText = readableColor(danger, mixColors(danger, surface, dark ? 0.18 : 0.12), text);
	var steerBackground = mixColors(warning, background, dark ? 0.32 : 0.18);
	var shadow = dark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(20, 23, 26, 0.14)';
	var vars = {
		'--ustp-bg': colorToRgb(background),
		'--ustp-surface': colorToRgb(surface),
		'--ustp-surface-2': colorToRgb(surface2),
		'--ustp-border': colorToRgba(text, dark ? 0.24 : 0.18),
		'--ustp-border-strong': colorToRgba(accent, 0.55),
		'--ustp-text': colorToRgb(text),
		'--ustp-muted': colorToRgb(muted),
		'--ustp-accent': colorToRgb(accent),
		'--ustp-accent-text': colorToRgb(accentText),
		'--ustp-accent-soft': colorToRgba(accent, dark ? 0.16 : 0.12),
		'--ustp-accent-ink': colorToRgb(readableColor(text, accent, background)),
		'--ustp-green': colorToRgb(success),
		'--ustp-green-text': colorToRgb(successText),
		'--ustp-amber': colorToRgb(warning),
		'--ustp-amber-text': colorToRgb(warningText),
		'--ustp-red': colorToRgb(danger),
		'--ustp-red-text': colorToRgb(dangerText),
		'--ustp-success-soft': colorToRgba(success, dark ? 0.16 : 0.12),
		'--ustp-warning-soft': colorToRgba(warning, dark ? 0.18 : 0.14),
		'--ustp-danger-soft': colorToRgba(danger, dark ? 0.18 : 0.12),
		'--ustp-grid': colorToRgba(text, dark ? 0.16 : 0.12),
		'--ustp-shadow': shadow,
		'--ustp-label-bg': colorToRgb(surface2),
		'--ustp-steer-bg': colorToRgb(steerBackground),
		'--ustp-steer-text': colorToRgb(readableColor(warning, steerBackground, text))
	};
	var signature = Object.keys(vars).map(function(name) { return name + '=' + vars[name]; }).join(';') + ';theme=' + (dark ? 'dark' : 'light');
	var changed = root.getAttribute('data-ustp-theme-signature') !== signature;

	Object.keys(vars).forEach(function(name) {
		root.style.setProperty(name, vars[name]);
	});
	root.setAttribute('data-ustp-theme', dark ? 'dark' : 'light');
	root.setAttribute('data-ustp-theme-signature', signature);
	if (changed) emitThemeChange(root);
	return { dark: dark, vars: vars };
}

function observeTheme(root) {
	if (!root) return function() {};
	var win = document.defaultView || (typeof window !== 'undefined' ? window : null);
	var stopped = false;
	var queued = false;
	var frame = null;
	var raf = win && win.requestAnimationFrame ? win.requestAnimationFrame.bind(win) : function(fn) { return setTimeout(fn, 0); };
	var cancel = win && win.cancelAnimationFrame ? win.cancelAnimationFrame.bind(win) : clearTimeout;

	function refresh() {
		frame = null;
		queued = false;
		if (!stopped) applyTheme(root);
	}
	function schedule() {
		if (stopped || queued) return;
		queued = true;
		frame = raf(refresh);
	}
	function onTransitionEnd() {
		schedule();
	}

	var observer = null;
	if (typeof MutationObserver === 'function') {
		observer = new MutationObserver(schedule);
		if (document.documentElement) observer.observe(document.documentElement, { attributes: true });
		if (document.body) observer.observe(document.body, { attributes: true });
	}

	var media = win && win.matchMedia ? win.matchMedia('(prefers-color-scheme: dark)') : null;
	if (media) {
		if (media.addEventListener) media.addEventListener('change', schedule);
		else if (media.addListener) media.addListener(schedule);
	}
	if (document.addEventListener) document.addEventListener('transitionend', onTransitionEnd, true);

	schedule();
	return function() {
		stopped = true;
		if (observer) observer.disconnect();
		if (media) {
			if (media.removeEventListener) media.removeEventListener('change', schedule);
			else if (media.removeListener) media.removeListener(schedule);
		}
		if (document.removeEventListener) document.removeEventListener('transitionend', onTransitionEnd, true);
		if (frame !== null) cancel(frame);
	};
}

return baseclass.extend({
	applyTheme: applyTheme,
	observeTheme: observeTheme
});
