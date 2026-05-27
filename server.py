"""
Chat WebSocket Server
Run: python server.py
Requires: pip install websockets
"""

import asyncio
import json
import websockets
import datetime
from collections import defaultdict

# Store connected clients: {websocket: {username, room, color}}
clients = {}

# Store rooms: {room_name: set of websockets}
rooms = defaultdict(set)

# Message history per room (last 50)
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


async def broadcast_to_room(room, message, exclude=None):
    """Send a message to all clients in a room."""
    for ws in list(rooms[room]):
        if ws != exclude and ws in clients:
            try:
                await ws.send(json.dumps(message))
            except websockets.exceptions.ConnectionClosed:
                pass


async def send_user_list(room):
    """Broadcast updated user list for a room."""
    users = [
        {"username": clients[ws]["username"], "color": clients[ws]["color"]}
        for ws in rooms[room] if ws in clients
    ]
    msg = {"type": "user_list", "users": users, "room": room}
    await broadcast_to_room(room, msg)


async def handle_client(websocket):
    """Handle a single client connection."""
    client_room = None
    client_username = None

    try:
        async for raw in websocket:
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue

            msg_type = data.get("type")

            # --- JOIN ---
            if msg_type == "join":
                username = data.get("username", "Anonymous").strip()[:20]
                room = data.get("room", "General").strip()[:30]

                if not username:
                    username = "Anonymous"
                if not room:
                    room = "General"

                # Leave old room if switching
                if client_room and client_room in rooms:
                    rooms[client_room].discard(websocket)
                    await send_user_list(client_room)
                    leave_msg = {
                        "type": "system",
                        "text": f"{client_username} left the room.",
                        "time": now(),
                        "room": client_room
                    }
                    await broadcast_to_room(client_room, leave_msg)

                client_username = username
                client_room = room
                clients[websocket] = {
                    "username": username,
                    "room": room,
                    "color": get_next_color()
                }
                rooms[room].add(websocket)

                # Send chat history
                await websocket.send(json.dumps({
                    "type": "history",
                    "messages": history[room],
                    "room": room
                }))

                # Announce join
                join_msg = {
                    "type": "system",
                    "text": f"{username} joined the room.",
                    "time": now(),
                    "room": room
                }
                history[room].append(join_msg)
                if len(history[room]) > 50:
                    history[room] = history[room][-50:]

                await broadcast_to_room(room, join_msg)
                await send_user_list(room)

                # Confirm join to client
                await websocket.send(json.dumps({
                    "type": "joined",
                    "username": username,
                    "room": room,
                    "color": clients[websocket]["color"]
                }))

            # --- CHAT MESSAGE ---
            elif msg_type == "message":
                if websocket not in clients or not client_room:
                    continue

                text = data.get("text", "").strip()[:500]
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
                if len(history[client_room]) > 50:
                    history[client_room] = history[client_room][-50:]

                await broadcast_to_room(client_room, chat_msg)

            # --- TYPING ---
            elif msg_type == "typing":
                if websocket not in clients or not client_room:
                    continue
                info = clients[websocket]
                typing_msg = {
                    "type": "typing",
                    "username": info["username"],
                    "is_typing": data.get("is_typing", False),
                    "room": client_room
                }
                await broadcast_to_room(client_room, typing_msg, exclude=websocket)

    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        # Cleanup on disconnect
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
            if len(history[room]) > 50:
                history[room] = history[room][-50:]

            await broadcast_to_room(room, leave_msg)
            await send_user_list(room)


async def main():
    host = "0.0.0.0"
    port = 8765
    print(f"🚀 Chat WebSocket server running at ws://{host}:{port}")
    print(f"   Open index.html in your browser to start chatting!")
    async with websockets.serve(handle_client, host, port):
        await asyncio.Future()  # run forever


if __name__ == "__main__":
    asyncio.run(main())
