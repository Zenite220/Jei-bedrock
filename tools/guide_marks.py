"""The marks that tell RP/ui/mi/guide.json how to draw a row of the guidebook. Colour codes: a form without that file shows plain text."""
GUIDE = "§3§a§b§r"
BODY, NAV, TOOL, NOW = "§3§a§0§r", "§3§a§1§r", "§3§a§2§r", "§3§a§3§r"
KIND = {k: f"§3§c§{c}§r" for k, c in zip(("p", "h1", "h2", "recipe", "scene", "square", "wide", "item", "page", "root", "child"), "0123456789a")}
