"""Karachi Restaurant chat page. Sends each message to the n8n agent and shows the reply."""
import os
import uuid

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


def id_label(value: str) -> str:
    return f"{LABELS.get(value[:3], 'Reference')} ID"


def show(msg: dict) -> None:
    with st.chat_message(msg["role"]):
        st.markdown(msg["content"].replace("$", "\\$"))
        for value in msg.get("ids", []):
            st.success(f"{id_label(value)}: **{value}**")


st.set_page_config(page_title="Karachi Restaurant", page_icon="🍽️")
if "session_id" not in st.session_state:
    st.session_state.session_id = str(uuid.uuid4())
    st.session_state.messages = [{"role": "assistant", "content": WELCOME, "ids": []}]

st.title("Karachi Restaurant")
st.caption("Clifton, Karachi. Orders, table bookings and help. This is a student project.")

if not WEBHOOK_URL or not CHAT_KEY:
    st.error("Setup needed: copy .env.example to .env and fill in N8N_WEBHOOK_URL and N8N_CHAT_KEY.")
    st.stop()

for m in st.session_state.messages:
    show(m)

if prompt := st.chat_input("Type your message", max_chars=1000):
    user = {"role": "user", "content": prompt}
    st.session_state.messages.append(user)
    show(user)
    with st.spinner("Please wait..."):
        answer = ask_agent(prompt)
    bot = {"role": "assistant", "content": answer["reply"], "ids": answer["ids"]}
    st.session_state.messages.append(bot)
    show(bot)

with st.sidebar:
    st.header("Your references")
    ids = [i for m in st.session_state.messages for i in m.get("ids", [])]
    if ids:
        for value in dict.fromkeys(ids):
            st.caption(id_label(value))
            st.code(value, language=None)
    else:
        st.write("Your Order or Reservation ID will appear here.")
    if st.button("Start a new chat"):
        st.session_state.clear()
        st.rerun()
