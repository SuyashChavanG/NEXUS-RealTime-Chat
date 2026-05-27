from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
import uvicorn
import json
import datetime
from collections import defaultdict

app = FastAPI()

# Store connected clients
clients = {}

# Store rooms
rooms = defaultdict(set)

# Store history
history = defaultdict(list)

USER_COLORS = [
    "#E74C8B", "#3498DB", "#2ECC71", "#F39C12",
    "#9B59B6", "#1ABC9C", "#E67E22", "#E91E63",
    "#00BCD4", "#FF5722"
]

color_index = 0


def get_next_color():
    global color_index
    color = USER_COLORS[color_index % len(USER_COLORS)]
    color_index += 1
    return color


def now():
    return datetime.datetime.now().strftime("%H:%M")


@app.get("/")
async def home():
    return JSONResponse({
        "status": "NEXUS Chat Backend Running"
    })


async def broadcast_to_room(room, message, exclude=None):
    dead_clients = []

    for ws in rooms[room]:
        if ws != exclude:
            try:
                await ws.send_text(json.dumps(message))
            except:
                dead_clients.append(ws)

    for ws in dead_clients:
        rooms[room].discard(ws)
        clients.pop(ws, None)


async def send_user_list(room):
    users = [
        {
            "username": clients[ws]["username"],
            "color": clients[ws]["color"]
        }
        for ws in rooms[room]
        if ws in clients
    ]

    await broadcast_to_room(room, {
        "type": "user_list",
        "users": users,
        "room": room
    })


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):

    await websocket.accept()

    client_room = None
    client_username = None

    try:
        while True:

            raw = await websocket.receive_text()

            try:
                data = json.loads(raw)
            except:
                continue

            msg_type = data.get("type")

            # JOIN
            if msg_type == "join":

                username = data.get("username", "Anonymous")[:20]
                room = data.get("room", "General")[:30]

                client_username = username
                client_room = room

                clients[websocket] = {
                    "username": username,
                    "room": room,
                    "color": get_next_color()
                }

                rooms[room].add(websocket)

                # Send history
                await websocket.send_text(json.dumps({
                    "type": "history",
                    "messages": history[room]
                }))

                # Join message
                join_msg = {
                    "type": "system",
                    "text": f"{username} joined the room.",
                    "time": now(),
                    "room": room
                }

                history[room].append(join_msg)

                await broadcast_to_room(room, join_msg)

                await send_user_list(room)

                await websocket.send_text(json.dumps({
                    "type": "joined",
                    "username": username,
                    "room": room,
                    "color": clients[websocket]["color"]
                }))

            # MESSAGE
            elif msg_type == "message":

                if websocket not in clients:
                    continue

                text = data.get("text", "").strip()

                if not text:
                    continue

                info = clients[websocket]

                chat_msg = {
                    "type": "message",
                    "username": info["username"],
                    "color": info["color"],
                    "text": text,
                    "time": now(),
                    "room": client_room
                }

                history[client_room].append(chat_msg)

                await broadcast_to_room(client_room, chat_msg)

            # TYPING
            elif msg_type == "typing":

                if websocket not in clients:
                    continue

                info = clients[websocket]

                typing_msg = {
                    "type": "typing",
                    "username": info["username"],
                    "is_typing": data.get("is_typing", False),
                    "room": client_room
                }

                await broadcast_to_room(
                    client_room,
                    typing_msg,
                    exclude=websocket
                )

    except WebSocketDisconnect:

        if websocket in clients:

            info = clients.pop(websocket)

            room = info["room"]

            rooms[room].discard(websocket)

            leave_msg = {
                "type": "system",
                "text": f"{info['username']} left the chat.",
                "time": now(),
                "room": room
            }

            history[room].append(leave_msg)

            await broadcast_to_room(room, leave_msg)

            await send_user_list(room)


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=10000)