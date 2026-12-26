"""The marks that tell RP/ui/mi/guide.json and panel.json how to draw a form and its rows. Colour codes, so nobody sees them."""
GUIDE = "§3§a§b§r"                                       # every form of the mod starts with it; the next one says which screen it is
SCREEN = {k: f"§3§b§{i}§r" for i, k in enumerate(("book", "list", "goals", "recipes", "item_pipe", "fluid_pipe", "hammer", "ask"))}
BENCH = "§3§b§a§r"                                       # screens with the player's items below
BODY, NAV, TOOL, NOW = "§3§a§0§r", "§3§a§1§r", "§3§a§2§r", "§3§a§3§r"
# how a row of the page looks: text, title, picture with its name, line with a small picture. Every look costs controls in every row, so there are only four
P, H1, PIC, LINK = (f"§3§c§{c}§r" for c in "0123")
KIND = {"p": P, "h1": H1, "h2": P + "§6", "pic": PIC, "link": LINK, "root": "§f", "child": "§7"}
# rows of the lists, and a cell or button that can be pressed. A cell starts with COUNT characters for the number on it
LOOK = {"text": "§3§d§0§r", "line": "§3§d§1§r", "button": "§3§d§2§r", "picture": "§3§d§3§r", "on": "§3§d§4§r", "cell": "§3§d§5§r"}
COUNT = 5
