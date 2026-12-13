#!/usr/bin/env python3
"""线上 E2E：注册 -> 浏览 -> 下单 -> 模拟支付 -> Queues 采购 -> 自动交付。

走系统代理（HTTPS_PROXY），Python urllib 会自动使用，无需额外依赖。
用法：python scripts/e2e-cloud.py [API_BASE]
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error

API = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("E2E_API_URL") or "https://dm-api.baitiane.top").rstrip("/")


def call(method: str, path: str, body: dict | None = None, token: str | None = None):
    url = f"{API}{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=40) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw[:200]}


ok_count = 0
fail_count = 0


def check(name: str, cond: bool, detail: str = ""):
    global ok_count, fail_count
    if cond:
        ok_count += 1
        print(f"  [OK]   {name}")
    else:
        fail_count += 1
        print(f"  [FAIL] {name} {detail}")


def main():
    print("=" * 60)
    print(f"数字优选 · 线上 E2E   目标: {API}")
    print("=" * 60)

    print("\n[0] 健康检查")
    st, r = call("GET", "/api/health")
    check("API healthy(pg)", st == 200 and r.get("data", {}).get("status") == "healthy", str(r)[:160])
    check("驱动为 postgres", r.get("data", {}).get("driver") == "postgres", str(r.get("data")))

    print("\n[1] 注册与登录")
    user = f"e2e{int(time.time()) % 1000000}"
    st, r = call("POST", "/api/auth/register", {"username": user, "password": "e2e123456"})
    token = (r.get("data") or {}).get("token")
    check("注册并返回 token", bool(token), str(r)[:160])
    if not token:
        return

    st, r = call("GET", "/api/orders", token=token)
    check("注册 token 可鉴权", st == 200, f"status={st} {str(r)[:120]}")

    print("\n[2] 商品与 SKU")
    st, r = call("GET", "/api/products?pageSize=50")
    items = (r.get("data") or {}).get("items") or []
    check("商品列表非空", len(items) > 0, f"{len(items)} 件")
    target = next((p for p in items if p.get("slug") == "wzry-dianquan"), None)
    check("找到供应商商品", target is not None)
    st, r = call("GET", "/api/products/wzry-dianquan")
    data = r.get("data") or {}
    skus = data.get("skus") or []
    check("商品详情含 SKU", len(skus) > 0, str(r)[:120])
    if not skus:
        return

    print("\n[3] 下单 + 模拟支付")
    st, r = call("POST", "/api/orders", {"items": [{"productId": data["id"], "skuId": skus[0]["id"], "quantity": 1}]}, token)
    order = (r.get("data") or {}).get("order") or {}
    payment = (r.get("data") or {}).get("payment") or {}
    check("创建订单", st == 200 and bool(order.get("orderNo")), str(r)[:200])
    if not order.get("orderNo"):
        return
    print(f"     订单 {order['orderNo']}  金额 {order.get('payAmount')}")

    st, r = call("POST", "/api/payments/mock-pay", {"paymentNo": payment.get("paymentNo")}, token)
    check("模拟支付成功", (r.get("data") or {}).get("payment", {}).get("status") == "paid", str(r)[:160])

    print("\n[4] 等待 Queues 采购 + 自动交付（最长 100s）")
    status = ""
    for i in range(25):
        st, r = call("GET", f"/api/orders/{order['id']}", token=token)
        status = ((r.get("data") or {}).get("order") or {}).get("status", "")
        print(f"     [{i + 1}] 状态: {status}")
        if status in ("completed", "delivered", "waiting_payment", "failed", "cancelled"):
            break
        time.sleep(4)
    check("订单达到已交付/完成", status in ("completed", "delivered"), f"当前 {status}")

    procs = (r.get("data") or {}).get("procurements") or []
    check("生成采购单并关联供应商", bool(procs) and bool(procs[0].get("supplierId")), str(procs[:1])[:200])
    check("保留采购成本快照", float(procs[0].get("costPrice") or 0) > 0 if procs else False)

    print("\n[5] 交付内容")
    st, r = call("GET", f"/api/orders/{order['id']}/deliveries", token=token)
    dls = r.get("data") or []
    check("存在交付记录", len(dls) > 0, str(r)[:160])
    if dls:
        content = (dls[0].get("content") or "")[:60]
        check("交付内容为供应商卡密", "MOCK-" in content, content)

    print("\n" + "=" * 60)
    print(f"结果: 通过 {ok_count} / 失败 {fail_count}")
    print("=" * 60)
    sys.exit(1 if fail_count else 0)


if __name__ == "__main__":
    main()
