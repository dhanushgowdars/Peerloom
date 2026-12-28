"""Runs a request again when PostgreSQL stopped it to end a deadlock."""

from typing import Any

from fastapi.routing import APIRoute
from starlette.types import Message, Receive, Scope, Send

ATTEMPTS = 3


class RetryingRoute(APIRoute):
    """Safe because the failed attempt was rolled back, and its answer was never sent.

    The locking order should prevent deadlocks, so this is a second line of defence. After the
    last attempt the caller is told to try again.
    """

    async def handle(self, scope: Scope, receive: Receive, send: Send) -> None:
        messages: list[Message] = []  # The request body, kept to be read again

        for attempt in range(1, ATTEMPTS + 1):
            state: dict[str, Any] = {**scope.get("state", {}), "busy": False}
            place = 0
            busy = False

            async def read() -> Message:
                nonlocal place
                if place == len(messages):
                    messages.append(await receive())
                place += 1
                return messages[place - 1]

            async def write(message: Message) -> None:
                nonlocal busy
                if message["type"] == "http.response.start":
                    busy = state["busy"] and attempt < ATTEMPTS  # noqa: B023
                if not busy:
                    await send(message)

            await super().handle({**scope, "state": state}, read, write)
            if not busy:
                return
