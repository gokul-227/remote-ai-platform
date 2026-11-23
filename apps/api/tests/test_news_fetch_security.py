"""Feed discovery must never request private destinations, including redirects."""

import asyncio
import socket
from contextlib import asynccontextmanager

import httpx
import pytest

from app.domains.social import news


@pytest.mark.asyncio
@pytest.mark.parametrize("address", ["127.0.0.1", "169.254.169.254", "10.0.0.1", "::1"])
async def test_feed_refuses_private_dns_answers(monkeypatch, address):
    async def resolve(*args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, 443))]

    monkeypatch.setattr(asyncio.get_running_loop(), "getaddrinfo", resolve)
    with pytest.raises(httpx.ConnectError, match="public addresses"):
        await news._default_fetch("https://feed.example/rss")


@pytest.mark.asyncio
async def test_feed_pins_public_address_and_checks_redirect_destination(monkeypatch):
    requested = []

    async def resolve(host, *args, **kwargs):
        address = "93.184.216.34" if host == "feed.example" else "127.0.0.1"
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, 443))]

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["trust_env"] is False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        @asynccontextmanager
        async def stream(self, method, url, **kwargs):
            requested.append(str(url))
            assert kwargs["headers"]["Host"] == "feed.example"
            assert kwargs["extensions"]["sni_hostname"] == "feed.example"
            yield httpx.Response(302, headers={"location": "http://internal.example/private"})

    monkeypatch.setattr(asyncio.get_running_loop(), "getaddrinfo", resolve)
    monkeypatch.setattr(news.httpx, "AsyncClient", Client)
    with pytest.raises(httpx.ConnectError, match="public addresses"):
        await news._default_fetch("https://feed.example/rss")
    assert requested == ["https://93.184.216.34/rss"]
