# Karachi Restaurant: AI Restaurant Agent

A chat agent for a fictional restaurant in Karachi. It answers questions from a knowledge base, takes delivery orders, books tables and records complaints.

**Built with:** n8n (agent and tools), Streamlit (chat page), Google Gemini (model). All customer data is made up.

**Live demo:** [Open the chat app](https://karachi-restaurant-agent-97m7gfd3hhfwi39wnvtavz.streamlit.app/)

## Architecture

```mermaid
flowchart LR
  U[Customer] --> S[Streamlit chat page]
  S -->|message + session ID + secret key| W[n8n webhook]
  W --> A[AI agent with chat memory]
  K[Knowledge base] --> A
  G[Gemini model] --> A
  A --> O[Order tool]
  A --> R[Reservation tool]
  A --> C[Complaint tool]
  O --> D[(n8n data tables)]
  R --> D
  C --> D
  D --> X[CSV export]
```

The model only handles the conversation. Prices, totals, table choice, dates and permissions are checked by code in the tools:

- **Orders:** the total comes from the menu in code. An order is saved only if the customer confirms in a later message, and one quote can be saved only once.
- **Promo code:** `Karachirestaurant123` gives 20% off the food total, on one order per email. It does not apply to deals. Customers can type it in the chat or use the coupon box. The code is checked in the order tool, not by the AI, and the agent does not reveal it.
- **Order form:** the page has boxes for food, amounts, name, email, area, address and coupon. It checks them, then sends one message to the agent. The order tool checks everything again.
- **Deals:** fixed-price deals for 2, 3, 4 and 5 people (P2 to P5), cheaper than buying the items separately.
- **Reservations:** picks the smallest free table for 90 minutes. If none is free, it returns up to three other times on that day.
- **Complaints:** saved only if the Order ID exists.
- **Privacy:** checking or cancelling needs the ID and the matching email. A wrong ID and a wrong email get the same answer.

## Files

| Path | What it is |
|---|---|
| `app.py`, `style.css` | Chat page and its design |
| `knowledge_base.md` | Menu, hours, delivery, tables and policies |
| `n8n/` | Five exported workflows, without credentials |
| `rules/` | The code used inside the three tools |
| `tests/test_rules.js` | 62 automatic checks of the rules |
| `docs/test_cases.md` | Test table |
| `data/` | Sample CSV files with made-up data |

## Setup

### 1. n8n (skip steps 1 to 3 if the workflows are already in your n8n)

1. Create four data tables:
   - `orders`: order_id, name, email, address, items, status, created_at, promo_code (text); quantity, total, discount (number)
   - `reservations`: reservation_id, name, email, date, start_time, status (text); party_size, table_no (number)
   - `complaints`: complaint_id, order_id, description, status, created_at (text)
   - `order_drafts`: session_id, turn_id, payload, created_at (text); used (boolean)
2. Import the files in `n8n/`, tools first (2, 3, 4), then 1 and 5.
3. Choose your own table in every data table node, and your own tool workflow in the seven tools under the agent.
4. In **Karachi Restaurant - Chat Agent**, open **Chat Message** and create a *Header Auth* credential. Name: `X-Saffron-Key`. Value: a long random password.
5. Open **Google Gemini Chat Model** and **Backup Gemini Model** and choose your own Gemini API key in both. The first uses `gemini-3.5-flash-lite`; the backup, `gemini-3.8-flash`, takes over if the first one fails.
6. Publish the three tools first, then the chat agent.

### 2. Chat page

```
pip install -r requirements.txt
copy .env.example .env        (Mac or Linux: cp .env.example .env)
streamlit run app.py
```

Put the webhook address and the same secret key in `.env` before running. Never upload `.env`.

### Deploy online (optional)

On Streamlit Community Cloud, choose this repository, branch `main` and file `app.py`. Add the two settings from `.env.example` in the app's **Secrets**, with each value in double quotes. Never put the real password in this repository.

### 3. CSV files

Open **Karachi Restaurant - Export CSV Files** in n8n, run it, and download the file from each of the three last nodes.

### 4. Rule checks

```
npm install luxon
node tests/test_rules.js
```

## Known limits

- The agent sometimes answers an English message in Roman Urdu when it contains dish names.
- Delivery orders work only during order hours in Pakistan time: 12:00 to 22:15, and from 14:00 on Friday.
- Two people booking the last table at the same moment could both succeed, because n8n data tables have no locking.
- Chat memory is short-term. Restarting n8n clears it, but saved orders and bookings remain.
- The menu is in both `knowledge_base.md` and the order rules. Change both if a price changes. Deals are also shown in `app.py`.

## Screenshots

Add your screenshots here: a question, an order with its ID, a booking, a double booking and a complaint.
