import { useEffect, useState } from "react";
import { FaGlobeAsia } from "react-icons/fa";
import { flagCodeFor } from "../utils/countryFlags";
import "../styles/country-flag.css";

// One SVG per country, fetched only when that country is shown (a lazy glob,
// not an import of the whole set), so the flags cost nothing until used.
const loaders = import.meta.glob("/node_modules/country-flag-icons/3x2/*.svg", {
  query: "?url",
  import: "default",
});

const urlCache = new Map();

const loadFlag = (code) => {
  if (urlCache.has(code)) return Promise.resolve(urlCache.get(code));
  const load = loaders[`/node_modules/country-flag-icons/3x2/${code}.svg`];
  if (!load) return Promise.resolve("");
  return load().then((url) => {
    urlCache.set(code, url);
    return url;
  });
};

/**
 * The flag of `country` (a country name), or a globe when the name is not a
 * known country. Decorative: the country name is always printed next to it,
 * so it is hidden from screen readers.
 */
export default function CountryFlag({ country, className = "" }) {
  const code = flagCodeFor(country);
  // The loaded URL is remembered together with the code it belongs to, so a
  // change of country never shows the previous country's flag.
  const [loaded, setLoaded] = useState({ code: "", url: "" });
  const src = !code ? "" : urlCache.get(code) || (loaded.code === code ? loaded.url : "");

  useEffect(() => {
    if (!code || urlCache.has(code)) return undefined;
    let cancelled = false;
    loadFlag(code)
      .then((url) => {
        if (!cancelled) setLoaded({ code, url });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (src) {
    return <img className={`country-flag ${className}`.trim()} src={src} alt="" aria-hidden="true" draggable="false" />;
  }
  // Unknown country, or the flag is still loading: same footprint as a flag.
  return (
    <span className={`country-flag country-flag--fallback ${className}`.trim()} aria-hidden="true">
      <FaGlobeAsia />
    </span>
  );
}
