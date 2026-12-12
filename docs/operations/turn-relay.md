# TURN relay (coturn) for in-app calls

In-app calls are peer-to-peer WebRTC. STUN alone fails when either side is behind a strict (symmetric)
NAT or a corporate firewall; a TURN relay carries the media instead. Media stays end-to-end encrypted
(DTLS-SRTP): the relay forwards packets it cannot read.

## How it works
- `turn` service in `infra/docker/docker-compose.prod.yml` (profile `turn`, host networking), started by
  `infra/docker/deploy.sh` only when `TURN_SECRET` is set. A relay failure never fails a deploy.
- The API hands each member short-lived credentials with the call signals
  (`ice_servers()` in `apps/api/app/domains/meetings/router.py`): username `expiry:user-id`, password
  `base64(HMAC-SHA1(TURN_SECRET, username))`, valid `TURN_TTL_SECONDS` (1 h). coturn verifies them
  (`use-auth-secret`); the secret never reaches a browser.
- Without `TURN_SECRET`/`TURN_HOST` the API returns STUN only (previous behaviour).

## Hardening
- Only time-limited credentials; no static users; no admin CLI; no TLS listener (media is DTLS already).
- Relaying to private, loopback, link-local (cloud metadata), CGNAT, benchmark and multicast ranges is
  denied (`--denied-peer-ip`), so the relay cannot be used to reach the VCN or the VM itself.
- Quotas: 6 sessions per user, 200 total, 1 Mbit/s per session; 128 MB memory limit.
- Ports: 3478/udp+tcp and 49160–49200/udp only.

## Configuration (Infisical `prod:/vm`)
| Key | Meaning |
|---|---|
| `TURN_SECRET` | Shared secret (random, 64 chars). Rotate: set a new value, run `ops/vm/render-env.sh`, redeploy. |
| `TURN_HOST` | Public host or IP members connect to. |
| `TURN_EXTERNAL_IP` | `public/private` address pair (the VM sits behind Oracle's 1:1 NAT). |

## Network (one time)
1. VM firewall (done 2026-12-07): `firewall-cmd --permanent --add-port=3478/udp --add-port=3478/tcp --add-port=49160-49200/udp`.
2. **Oracle Cloud security list** (done 2026-12-12; allocation verified from outside over UDP and TCP): Networking → Virtual cloud networks → the VM's VCN →
   Security lists → Default → Add ingress rules, source `0.0.0.0/0`:
   UDP destination port `3478`; TCP destination port `3478`; UDP destination ports `49160-49200`.
   Ingress rules are free; egress stays within the Always Free 10 TB/month.

## Check
`turnutils_uclient` is in the coturn image. From the VM:
`sudo docker exec rap-prod-turn-1 sh -c 'ls /tmp/turnserver.conf'` (config written) and
`sudo docker logs rap-prod-turn-1 --tail 20` (listening on 3478). From a browser, open a call and check
`chrome://webrtc-internals` for a `relay` candidate.

## Cost
None: coturn runs on the existing Always Free VM; no paid service is involved.
