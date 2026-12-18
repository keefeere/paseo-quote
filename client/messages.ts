import { defineTranslations } from "@getpaseo/plugin/client";
import en from "./locales/en.json";
import uk from "./locales/uk.json";

export const messages = defineTranslations({ resources: { en, uk } });
