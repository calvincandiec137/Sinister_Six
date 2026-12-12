"""Small stateless Streamable HTTP client for Google's Gmail MCP endpoint."""
from __future__ import annotations

import json
from typing import Any

import httpx

from .config import get_settings
from .errors import AppError

PROTOCOL_VERSION = "2026-07-28"


def _jsonrpc_body(response: httpx.Response) -> dict[str, Any]:
    content_type = response.headers.get("content-type", "")
    if "text/event-stream" in content_type:
        payloads = [line[5:].strip() for line in response.text.splitlines() if line.startswith("data:")]
        for payload in reversed(payloads):
            try:
                parsed = json.loads(payload)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                continue
        raise AppError(502, "GMAIL_MCP_RESPONSE", "Gmail returned an unreadable MCP event stream.")
    try:
        parsed = response.json()
    except ValueError:
        raise AppError(502, "GMAIL_MCP_RESPONSE", "Gmail returned an unreadable MCP response.")
    if not isinstance(parsed, dict):
        raise AppError(502, "GMAIL_MCP_RESPONSE", "Gmail returned an unexpected MCP response.")
    return parsed


def _tool_data(result: dict[str, Any]) -> Any:
    if result.get("isError"):
        messages = [x.get("text", "") for x in result.get("content", []) if isinstance(x, dict)]
        raise AppError(502, "GMAIL_MCP_TOOL_ERROR", "Gmail could not complete that mailbox action.", details={"provider_message": " ".join(messages)[:500]})
    if "structuredContent" in result:
        return result["structuredContent"]
    for item in result.get("content", []):
        if isinstance(item, dict) and isinstance(item.get("text"), str):
            text = item["text"]
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                continue
    return result


def _http_error_hint(response: httpx.Response) -> str | None:
    """Extract only Google's short error message; never return an opaque body or request data."""
    try:
        payload = response.json()
    except ValueError:
        payload = None
    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, dict):
            hint = error.get("message") or error.get("status")
        elif isinstance(error, str):
            hint = error
        else:
            hint = payload.get("message")
        result = payload.get("result")
        if (response.status_code == 403 and isinstance(result, dict)
                and isinstance(result.get("tools"), list)):
            return "Google returned the Gmail MCP tool catalog with 403; enable Gmail MCP API on this OAuth client's project."
        if hint:
            return str(hint)[:300]
    elif response.headers.get("content-type", "").startswith("text/plain"):
        text = response.text.strip()
        if text and len(text) <= 300:
            return text
    challenge = response.headers.get("www-authenticate")
    if challenge:
        return challenge[:300]
    return None


def call_tool(access_token: str, name: str, arguments: dict[str, Any], *, request_state: str | None = None,
              input_responses: dict[str, Any] | None = None) -> Any:
    settings = get_settings()
    request_id = 1
    body = {
        "jsonrpc": "2.0",
        "id": request_id,
        "method": "tools/call",
        "params": {
            "name": name,
            "arguments": arguments,
            **({"requestState": request_state} if request_state is not None else {}),
            **({"inputResponses": input_responses} if input_responses is not None else {}),
            "_meta": {
                "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
                "io.modelcontextprotocol/clientInfo": {"name": "BriefReady", "version": "2.0.0"},
                "io.modelcontextprotocol/clientCapabilities": {"elicitation": {"form": {}}},
            },
        },
    }
    try:
        response = httpx.post(
            settings.gmail_mcp_url,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "MCP-Protocol-Version": PROTOCOL_VERSION,
                # MCP 2026-07-28 mirrors the JSON-RPC method and tool name in
                # headers; servers reject a request when either is missing or
                # differs from the JSON-RPC body.
                "Mcp-Method": "tools/call",
                "Mcp-Name": name,
                "Accept-Language": "en-US",
            },
            json=body,
            timeout=35,
        )
    except httpx.HTTPError:
        raise AppError(502, "GMAIL_UNAVAILABLE", "Could not reach Google's Gmail MCP service.")
    if response.status_code in (401, 403):
        hint = _http_error_hint(response)
        if response.status_code == 401:
            message = "Google returned HTTP 401; it did not accept this OAuth access token. Check token validity and the AI-agent OAuth client setting."
        else:
            message = "Google returned HTTP 403; Gmail MCP access is denied. Check the Gmail scopes and enable Gmail MCP API in the same project as this OAuth client."
        if hint:
            message += f" Google says: {hint}"
        raise AppError(503, "GMAIL_MCP_AUTH_REJECTED", message)
    if response.status_code >= 400:
        hint = _http_error_hint(response)
        message = f"Gmail MCP returned HTTP {response.status_code}."
        if hint:
            message += f" Google says: {hint}"
        raise AppError(502, "GMAIL_MCP_HTTP", message)
    envelope = _jsonrpc_body(response)
    if "error" in envelope:
        err = envelope.get("error") or {}
        code = err.get("code")
        if code in (-32601, -32602):
            raise AppError(502, "GMAIL_MCP_PROTOCOL", "Gmail MCP rejected the requested operation.")
        raise AppError(502, "GMAIL_MCP_ERROR", "Gmail MCP could not complete the operation.")
    result = envelope.get("result")
    if not isinstance(result, dict):
        raise AppError(502, "GMAIL_MCP_RESPONSE", "Gmail MCP returned an unexpected result.")
    if result.get("resultType") == "input_required":
        return {"_mcp_input_required": result}
    return _tool_data(result)
