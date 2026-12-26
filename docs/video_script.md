# Demo video plan (about 2 minutes 30 seconds)

Record between 12:00 and 22:15 (from 14:00 on Friday), or orders will be refused. Use made-up names and emails. Keep the `.env` file and n8n credentials off the screen.

| Time | Show | Say |
|---|---|---|
| 0:00 | Chat page | This is an AI agent for Karachi Restaurant, built with n8n, Streamlit and Gemini. |
| 0:15 | Ask the biryani price, then ask for sushi | It answers only from the knowledge base and does not invent dishes. |
| 0:35 | Place an order and say yes | It shows the total, waits for my confirmation, then gives an Order ID. |
| 1:05 | Book table for 10, then start a new chat and ask for 8 people at an overlapping time | Each booking holds a table for 90 minutes, so it offers other times. |
| 1:35 | Complaint with a wrong ID, then the correct one | It checks that the order exists before saving. |
| 1:55 | Off-topic question | It politely refuses. |
| 2:05 | n8n agent and data tables | The AI handles the chat, and code checks prices, tables and dates. |
