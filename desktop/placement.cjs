function appOrigin(input, development) {
  const url = URL.parse(input);
  const loopback = url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !(development && loopback && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Set READCODE_DESKTOP_ORIGIN to the Readcode HTTPS origin.");
  }
  return url.origin;
}

function selectDisplay(displays, preferred, housings) {
  const matched = displays.flatMap(display => {
    const housing = housings.find(item => {
      const { x, y, width } = display.bounds;
      return item.width > 0 && item.depth > 0 && item.x >= x && item.x + item.width <= x + width &&
        Math.abs(item.y - y) <= 2 && (item.id === display.id || Math.abs(item.x + item.width / 2 - x - width / 2) < width / 4);
    });
    return housing ? [{ display, housing }] : [];
  });
  return matched.find(item => item.display.id === preferred.id) ?? matched[0] ?? { display: preferred };
}

function placement(display, housing, expanded, platform) {
  const available = housing ? display.bounds : display.workArea;
  const depth = housing ? Math.round(housing.depth) : 0;
  const width = Math.round(Math.min(available.width, expanded ? 440 : housing ? housing.width + 20 : 238));
  const center = housing ? housing.x + housing.width / 2 : available.x + available.width / 2;
  const x = Math.round(Math.max(available.x, Math.min(center - width / 2, available.x + available.width - width)));
  const y = housing ? Math.round(housing.y) + depth : available.y + 6;
  const height = Math.max(1, Math.min(available.y + available.height - y, expanded ? 496 : housing ? 29 : 38));
  return {
    bounds: { x, y, width, height },
    housingBounds: housing ? {
      x: Math.round(housing.x) - 3, y: Math.round(housing.y), width: Math.round(housing.width) + 6, height: depth + 1,
    } : null,
    layout: { mode: housing ? "physical" : platform === "darwin" ? "mac-fallback" : "virtual" },
  };
}

module.exports = { appOrigin, selectDisplay, placement };
