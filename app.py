"""Karachi Restaurant chat page. Sends each message to the n8n agent and shows the reply."""
import html
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
import streamlit as st
from dotenv import load_dotenv

load_dotenv()
WEBHOOK_URL = os.getenv("N8N_WEBHOOK_URL", "")
CHAT_KEY = os.getenv("N8N_CHAT_KEY", "")
WELCOME = (
    "Assalam-o-Alaikum! Welcome to Karachi Restaurant. I can answer questions about our menu, "
    "take a delivery order, book a table or record a complaint. How can I help?"
)
ACTIONS = {
    "See the menu": "Please show me the menu with prices.",
    "Order food": None,  # opens the order form
    "Book a table": "I want to book a table.",
    "Make a complaint": "I want to make a complaint about an order.",
}
# Shown as buttons. Prices must match the deals in knowledge_base.md and the order rules.
DEALS = [
    (2, "1,600", "1 chicken karahi, 4 roti, 2 soft drinks"),
    (3, "2,600", "3 chicken biryani, 1 seekh kebab, 3 soft drinks"),
    (4, "3,700", "1 chicken karahi, 1 seekh kebab, 2 chicken biryani, 8 roti, 4 soft drinks"),
    (5, "5,400", "1 mutton karahi, 1 malai boti, 3 chicken biryani, 10 roti, 5 soft drinks"),
]
AVATARS = {"assistant": ":material/restaurant:", "user": ":material/person:"}
LABELS = {"ORD": "Order", "RES": "Reservation", "CMP": "Complaint"}


def ask_agent(message: str) -> dict:
    """Return {"reply": str, "ids": list}. Errors become a friendly reply."""
    try:
        r = requests.post(
            WEBHOOK_URL,
            json={"session_id": st.session_state.session_id, "message": message},
            headers={"X-Saffron-Key": CHAT_KEY},
            timeout=90,
        )
        if r.status_code in (401, 403):
            return {"reply": "The chat key is wrong. Check N8N_CHAT_KEY in the .env file.", "ids": []}
        if r.status_code == 404:
            return {"reply": "The n8n workflow is not published, or the address in .env is wrong.", "ids": []}
        r.raise_for_status()
        data = r.json()
        return {"reply": str(data["reply"]), "ids": list(data.get("ids") or [])}
    except requests.Timeout:
        return {"reply": "This is taking too long. Your last request may still have gone through, "
                         "so please ask me before trying it again.", "ids": []}
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return {"reply": "Sorry, the assistant is not available right now. Please try again in a minute.", "ids": []}


def load_menu() -> tuple[dict, dict]:
    """Dishes, deals and delivery areas, read from knowledge_base.md so prices live in one place."""
    text = Path(__file__).with_name("knowledge_base.md").read_text(encoding="utf-8")
    price = lambda p: int(p.replace(",", ""))
    menu = {c: (n, price(p)) for c, n, p in re.findall(r"^\| ([SMBRDK]\d) \| (.+?) \| ([\d,]+) \|", text, re.M)}
    menu |= {c: (n, price(p)) for c, n, p in re.findall(r"^\| (P\d) \| (.+?) \| .+? \| ([\d,]+) \|", text, re.M)}
    areas = {a: (int(f), t) for a, f, t in re.findall(r"^\| (\w+) \| (\d+) \| (\d+ to \d+ minutes) \|", text, re.M)}
    return menu, areas


MENU, AREAS = load_menu()


def pk_now() -> datetime:
    """Pakistan time (UTC+5, no daylight saving)."""
    return datetime.now(timezone(timedelta(hours=5)))


def delivery_open() -> bool:
    now = pk_now()
    return (14 if now.weekday() == 4 else 12) * 60 <= now.hour * 60 + now.minute <= 22 * 60 + 15


@st.dialog("Your order", width="large")
def order_form(first_item: str | None = None) -> None:
    """Collect the order in boxes, then send it to the agent as one clear message."""
    if st.button("Go back", icon=":material/arrow_back:", key="form_back"):
        st.rerun()  # closes the form
    if not delivery_open():
        st.warning("Delivery orders are closed now. Order from 12:00 pm to 10:15 pm, or from 2:00 pm on Friday.")
        return
    codes = st.multiselect(
        "Food", list(MENU), default=[first_item] if first_item else [], max_selections=10,
        format_func=lambda c: f"{MENU[c][0]}, Rs {MENU[c][1]:,}", placeholder="Choose your food", select_all=False)
    amounts = {c: st.number_input(f"How many: {MENU[c][0]}", 1, 20, 1, key=f"qty_{c}") for c in codes}
    food = sum(MENU[c][1] * q for c, q in amounts.items())
    if codes:
        st.markdown(f"**Food total: Rs {food:,}**")
    with st.form("order_details", border=False):
        name = st.text_input("Name", max_chars=60, placeholder="Ali Khan", autocomplete="name")
        email = st.text_input("Email", max_chars=100, placeholder="ali@example.com", autocomplete="email")
        area = st.selectbox("Delivery area", list(AREAS), index=None, placeholder="Choose your area",
                            format_func=lambda a: f"{a}, Rs {AREAS[a][0]} delivery, {AREAS[a][1]}")
        address = st.text_input("Address", max_chars=200, placeholder="House 12, Street 5", autocomplete="street-address")
        coupon = st.text_input("Coupon code (optional)", max_chars=30)
        note = st.empty()
        sent = st.form_submit_button("See my total", type="primary", width="stretch")
    if not sent:
        return
    name, email, address, coupon = (" ".join(v.split()) for v in (name, email, address, coupon))
    problems = [text for bad, text in (
        (not codes, "Choose your food."),
        (codes and food < 800, f"The minimum order is Rs 800. Your food comes to Rs {food}."),
        (len(name) < 2, "Enter your name."),
        (not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}", email), "Enter a full email, like ali@example.com."),
        (not area, "Choose your delivery area."),
        (len(address) < 8, "Enter your house and street."),
    ) if bad]
    if problems:
        note.error("  \n".join(problems))
        return
    lines = [f"Items: {', '.join(f'{q} x {MENU[c][0]} [{c}]' for c, q in amounts.items())}",
             f"Name: {name}", f"Email: {email}", f"Address: {address}", f"Area: {area}"]
    if coupon:
        lines.append(f"Promo code: {coupon}")
    st.session_state.pending = "I want to order for home delivery.\n\n- " + "\n- ".join(lines)
    st.rerun()


def id_label(value: str) -> str:
    return f"{LABELS.get(value[:3], 'Reference')} ID"


def show(msg: dict, n: int) -> None:
    with st.container(key=f"{msg['role']}_{n}"):
        with st.chat_message(msg["role"], avatar=AVATARS[msg["role"]]):
            st.markdown(msg["content"].replace("$", "\\$"))
            for value in msg.get("ids", []):
                st.html(f'<div class="slip"><span>{id_label(value)}, please keep it</span>'
                        f"<strong>{html.escape(value)}</strong></div>")


def hours_line() -> str:
    now = pk_now()
    opens = 14 if now.weekday() == 4 else 12
    mins = now.hour * 60 + now.minute
    if mins < opens * 60:
        return f'<b class="shut">Closed now.</b> We open at {opens - 12 or 12}:00 pm today.'
    if mins <= 22 * 60 + 15:
        return "<b>Open now.</b> Delivery orders until 10:15 pm."
    if mins < 23 * 60:
        return "<b>Open now</b> until 11:00 pm. Delivery orders have ended for today."
    return '<b class="shut">Closed now.</b> You can still book a table for another day.'


def header() -> None:
    st.html(f"""<div class="board"><div class="petals"></div><div class="board-in">
        <h1 class="en">Karachi<br>Restaurant</h1>
        <div class="ur" lang="ur" dir="rtl">کراچی<br>ریسٹورنٹ</div></div></div>
        <p class="hours">{hours_line()}</p>""")


st.set_page_config(page_title="Karachi Restaurant", page_icon="🍽️")
st.html(f"<style>{Path(__file__).with_name('style.css').read_text(encoding='utf-8')}</style>")
if "session_id" not in st.session_state:
    st.session_state.session_id = str(uuid.uuid4())
    st.session_state.messages = [{"role": "assistant", "content": WELCOME, "ids": []}]
messages = st.session_state.messages

header()

if not WEBHOOK_URL or not CHAT_KEY:
    st.error("Setup needed: add N8N_WEBHOOK_URL and N8N_CHAT_KEY to the .env file, or to Secrets on Streamlit Cloud.")
    st.stop()

# The start page shows the buttons and deals. Going back to it keeps the chat.
starting = st.session_state.get("home", True)
chatted = len(messages) > 1
if starting:
    show(messages[0], 0)
else:
    if st.button("Back to start page", icon=":material/arrow_back:", key="back_top"):
        st.session_state.home = True
        st.rerun()
    for i, m in enumerate(messages):
        show(m, i)

# On the start screen the message box sits in the page, so the page opens at the top.
# Once the chat starts, it stays fixed at the bottom of the screen.
prompt = None if starting else st.chat_input("Type your message", max_chars=1000, key="chat")
tools = st.empty()
with tools.container():
    if starting:
        if chatted and st.button("Return to my chat", icon=":material/chat:", key="return_chat", width="stretch"):
            st.session_state.home = False
            st.rerun()
        with st.container(key="first"):
            prompt = st.chat_input("Type your message", max_chars=1000, key="first_message")
        with st.container(key="actions"):
            for label, text in ACTIONS.items():
                if st.button(label):
                    if text:
                        prompt = text
                    else:
                        order_form()
        with st.container(key="deals"):
            st.html('<h2 class="deals-title">Deals for 2 to 5 people</h2>')
            for people, price, includes in DEALS:
                if st.button(f"**{people} people, Rs {price}**  \n{includes}", key=f"deal_{people}", width="stretch"):
                    order_form(f"P{people}")
    else:
        last = messages[-1]["content"].lower()
        with st.container(key="next"):
            # The agent has shown a total and asked for a yes. The server still checks everything.
            if not messages[-1]["ids"] and "total" in last and "confirm" in last:
                if st.button("Yes, confirm my order", type="primary", width="stretch"):
                    prompt = "Yes, confirm my order."
            if st.button("Open the order form", icon=":material/edit_note:", width="stretch"):
                order_form()
            if st.button("Back to start page", icon=":material/arrow_back:", key="back_bottom", width="stretch"):
                st.session_state.home = True
                st.rerun()
    with st.container(key="coupon"), st.expander("Have a coupon code?", icon=":material/sell:"):
        with st.form("coupon_form", clear_on_submit=True, border=False):
            code = st.text_input("Coupon code", max_chars=30, placeholder="Enter your code")
            if st.form_submit_button("Use code"):
                if code.strip():
                    prompt = f"My coupon code is {code.strip()}"
                else:
                    st.warning("Enter your code first.")
            st.caption("For delivery orders, one order per customer. Not valid on deals.")

prompt = st.session_state.pop("pending", None) or prompt
if prompt:
    tools.empty()
    st.session_state.home = False
    messages.append({"role": "user", "content": prompt})
    show(messages[-1], len(messages) - 1)
    with st.spinner("Checking with the kitchen..."):
        answer = ask_agent(prompt)
    messages.append({"role": "assistant", "content": answer["reply"], "ids": answer["ids"]})
    st.rerun()

with st.sidebar:
    st.header("Your IDs")
    ids = [i for m in messages for i in m.get("ids", [])]
    if ids:
        for value in dict.fromkeys(ids):
            st.caption(id_label(value))
            st.code(value, language=None)
    else:
        st.write("Your order or reservation ID will appear here.")
    if st.button("Start a new chat"):
        st.session_state.clear()
        st.rerun()
    st.caption("Karachi Restaurant is a student project. Please use made-up names and emails.")
