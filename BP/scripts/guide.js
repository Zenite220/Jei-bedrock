// The manual. All its pages are in the resource pack (RP/ui/modularrouters/manual.json), so the server sends one small form
// and the client turns the pages by itself, without waiting.
import { show } from "./forms.js";

export const guideScreen = (player) => show(player, "book", { title: {} });
