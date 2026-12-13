#!/usr/bin/env bash
# 线上 E2E：注册 -> 下单 -> 模拟支付 -> Queues 采购 -> 自动交付
# 用法: bash scripts/e2e-cloud.sh [API_BASE]
set -u
API="${1:-https://dm-api.baitiane.top}"
TMP=".e2e-tmp"
mkdir -p "$TMP"

jget() { python -c "
import json,sys
d=json.load(open(sys.argv[1]))
cur=d
for p in sys.argv[2].split('.'):
    if p=='':
        continue
    if isinstance(cur,list):
        cur=cur[int(p)] if p.isdigit() and int(p)<len(cur) else None
    elif isinstance(cur,dict):
        cur=cur.get(p)
    else:
        cur=None
    if cur is None:
        break
print('' if cur is None else (json.dumps(cur,ensure_ascii=False) if isinstance(cur,(dict,list)) else cur))
" "$1" "$2"; }

USER_NAME="e2e$(date +%s)$RANDOM"
echo "== 1. 注册 $USER_NAME =="
curl -s --retry 2 -m 40 -X POST "$API/api/auth/register" -H "Content-Type: application/json" \
  -d "{\"username\":\"$USER_NAME\",\"password\":\"e2e123456\"}" -o "$TMP/reg.json"
TOKEN=$(jget "$TMP/reg.json" data.token)
[ -z "$TOKEN" ] && { echo "注册失败"; head -c 300 "$TMP/reg.json"; exit 1; }
echo "   token ok"

echo "== 2. 商品详情 =="
curl -s --retry 2 -m 40 "$API/api/products/wzry-dianquan" -o "$TMP/prod.json"
PID=$(jget "$TMP/prod.json" data.id)
SKU=$(jget "$TMP/prod.json" data.skus.0.id)
echo "   product=$PID sku=$SKU"
[ -z "$SKU" ] && { echo "商品异常"; head -c 300 "$TMP/prod.json"; exit 1; }

echo "== 3. 下单 =="
curl -s --retry 2 -m 40 -X POST "$API/api/orders" -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d "{\"items\":[{\"productId\":\"$PID\",\"skuId\":\"$SKU\",\"quantity\":1}]}" -o "$TMP/order.json"
OID=$(jget "$TMP/order.json" data.order.id)
ONO=$(jget "$TMP/order.json" data.order.orderNo)
AMT=$(jget "$TMP/order.json" data.order.payAmount)
PNO=$(jget "$TMP/order.json" data.payment.paymentNo)
echo "   order=$ONO amount=$AMT"
[ -z "$PNO" ] && { echo "下单失败"; head -c 400 "$TMP/order.json"; exit 1; }

echo "== 4. 模拟支付 =="
curl -s --retry 2 -m 40 -X POST "$API/api/payments/mock-pay" -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d "{\"paymentNo\":\"$PNO\"}" -o "$TMP/pay.json"
echo "   支付结果: $(jget "$TMP/pay.json" data.payment.status)"

echo "== 5. 等待采购与交付（最长 100s）=="
STATUS=""
for i in $(seq 1 25); do
  curl -s -m 40 "$API/api/orders/$OID" -H "Authorization: Bearer $TOKEN" -o "$TMP/detail.json"
  STATUS=$(jget "$TMP/detail.json" data.order.status)
  echo "   [$i] $STATUS"
  case "$STATUS" in completed|delivered|waiting_payment|failed|cancelled) break;; esac
  sleep 4
done

echo "== 6. 采购单 =="
echo "   $(jget "$TMP/detail.json" data.procurements | head -c 300)"

echo "== 7. 交付内容 =="
curl -s -m 40 "$API/api/orders/$OID/deliveries" -H "Authorization: Bearer $TOKEN" -o "$TMP/dl.json"
echo "   $(head -c 320 "$TMP/dl.json")"

echo "== 结论: 订单 $ONO 最终状态 = $STATUS =="
rm -rf "$TMP"
