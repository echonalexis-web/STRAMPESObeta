import { useTranslation } from "react-i18next";
import { OTHERS } from "../../constants/nsrpOptions";

// Pure helpers for the NSRP Form 1 Rev 3 sections (kept out of shared.jsx so that
// file only exports components).

// `t` may be passed in by the page; otherwise the i18next hook supplies it.
export function useNsrpT(tProp) {
  const { t: tHook } = useTranslation();
  return typeof tProp === "function" ? tProp : tHook;
}

export const listOf = (value) => (Array.isArray(value) ? value : []);

export const hasOthers = (list) => listOf(list).includes(OTHERS);

// Adds `option` to `list`, or removes it when already there. Returns a new array.
export const toggleIn = (list, option) => {
  const current = listOf(list);
  return current.includes(option) ? current.filter((item) => item !== option) : [...current, option];
};
