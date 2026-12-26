"""Pieces of JSON UI that the guidebook (build_guide.py) and the other forms (build_panels.py) are made of."""
from guide_marks import *

FORM = "form_buttons"
TEXT = {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": FORM}
view = lambda source, target: {"binding_type": "view", "source_property_name": source, "target_property_name": target}
has = lambda prop, mark: f"(not (({prop} - '{mark}') = {prop}))"
when = lambda mark: [TEXT, view(has("#form_button_text", mark), "#visible")]
titled = lambda mark: [{"binding_name": "#title_text"}, view(has("#title_text", mark), "#visible")]
LINES = 20                                              # two lines of text
TOP = {"anchor_from": "top_left", "anchor_to": "top_left"}
LEFT = {"anchor_from": "left_middle", "anchor_to": "left_middle"}
RIGHT = {"anchor_from": "right_middle", "anchor_to": "right_middle"}
# without keep_ratio the game draws a plain colour as a square in the middle of its area
color = lambda r, g, b, a=1.0, **k: {"type": "image", "texture": "textures/ui/white_background", "keep_ratio": False, "color": [round(x / 255, 3) for x in (r, g, b)], "alpha": a, **k}
label = lambda **k: {"type": "label", "text": "#form_button_text", "color": [0.86, 0.87, 0.9], "shadow": False, "layer": 3, **TOP, **k, "bindings": [TEXT]}


def image(size, **k):
    return {"type": "image", "size": size, "layer": 3, **k, "bindings": [
        {"binding_name": "#form_button_texture", "binding_name_override": "#texture", "binding_type": "collection", "binding_collection_name": FORM},
        {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system", "binding_type": "collection", "binding_collection_name": FORM}]}


stack = lambda controls, **k: {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **TOP, **k, "controls": controls}
gap = lambda h, n="gap": {n: {"type": "panel", "size": ["100%", h]}}
hit = lambda ns, size, **k: {f"hit@{ns}.button": {"size": size, **k}}
# what every file with buttons defines: a button that lights up, for the row or cell it is in
PRESS = lambda ns, light: {"light": color(255, 255, 255, light, size=["100%", "100%"], layer=1),
                           "button@common.button": {"$pressed_button_name": "button.form_button_click", "bindings": [{"binding_type": "collection_details", "binding_collection_name": FORM}],
                                                    "default_control": "", "pressed_control": "hover", "controls": [{f"hover@{ns}.light": {}}]}}


# The rows are made only while their list is on the screen, as the game does it in its list of world templates. Without this every form
# would also make the rows of all the other lists.
def rows_if(test):
    return [{"binding_name": "#title_text"}, view(test, "#visible"), {"binding_condition": "visible", "binding_name": "#form_button_contents", "binding_name_override": "#collection_length"}]


rows_of = lambda ns, row, screen, **k: {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **TOP, **k, "collection_name": FORM,
                                        "factory": {"name": "buttons", "control_ids": {"button": f"@{ns}.{row}"}}, "bindings": rows_if(has("#title_text", SCREEN[screen]))}
scroll = lambda ns, content, **k: {"scroll@common.scrolling_panel": {**TOP, "$show_background": False, "size": ["100%", "100%"], "$scrolling_content": f"{ns}.{content}", "$scroll_size": [5, "100% - 4px"],
                                                                    "$scrolling_pane_size": ["100% - 4px", "100% - 2px"], "$scrolling_pane_offset": [2, 1], "$scroll_bar_right_padding_size": [0, 0], **k}}
