"""The marks that tell RP/ui/mi/guide.json how to draw a row of the guidebook. Colour codes: a form without that file shows plain text."""
GUIDE = "§3§a§b§r"
BODY, NAV, TOOL, NOW = "§3§a§0§r", "§3§a§1§r", "§3§a§2§r", "§3§a§3§r"
# how a row of the page looks: text, title, picture with its name, line with a small picture. Every look costs controls in every row, so there are only four
P, H1, PIC, LINK = (f"§3§c§{c}§r" for c in "0123")
KIND = {"p": P, "h1": H1, "h2": P + "§6", "pic": PIC, "link": LINK, "root": "§f", "child": "§7"}
