#!/bin/sh
# Runs ON xdroplet02, as `deploy`, fed over ssh by .woodpecker/deploy-production.yml:
#
#   ssh deploy@<droplet> "ORDP_TAG=<sha7> sh -s" < deploy/deploy-production.sh
#
# The pipeline has already rsynced deploy/compose.prod.yml into $DIR.  This
# brings the stack up on the tagged images and proves it answers.  The site
# block (ordp.projects.xram.net -> 127.0.0.1:3017) lives in droplet-infra's
# sites/projects.caddy, not here.
set -eu

DIR=${ORDP_DIR:-/opt/projects/openresearchdataplanner/deploy}
: "${ORDP_TAG:?ORDP_TAG (the tagged commit's short sha) is required}"
cd "$DIR"

# The admin key reads back feedback PII.  It's generated here, once, and
# nothing else writes it: it isn't in git, a CI secret or a log.  A redeploy
# keeps the existing one, so it only changes if someone deletes .env on purpose.
if [ ! -s .env ]; then
    echo "no .env yet: generating FEEDBACK_API_KEY_ADMIN on the droplet"
    umask 077
    key=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
    printf 'FEEDBACK_API_KEY_ADMIN=%s\n' "$key" > .env
fi

# Bind-mounted by compose.prod.yml.  Made here so it belongs to `deploy`;
# Docker would make it as root.
mkdir -p media/walkthroughs

export ORDP_TAG
echo "deploying openresearchdataplanner @ $ORDP_TAG"
docker compose -f compose.prod.yml pull </dev/null
docker compose -f compose.prod.yml up -d --remove-orphans </dev/null

# Both containers carry healthchecks; wait for them, then for the published
# port itself, which is what Caddy actually talks to.
i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' openresearchdataplanner-prod 2>/dev/null)" = healthy ] &&
      [ "$(docker inspect -f '{{.State.Health.Status}}' openresearchdataplanner-feedback-prod 2>/dev/null)" = healthy ]; do
    i=$((i + 1))
    if [ "$i" -gt 30 ]; then
        echo "FATAL: not healthy after 60s"
        docker compose -f compose.prod.yml ps </dev/null
        docker compose -f compose.prod.yml logs --tail 40 </dev/null
        exit 1
    fi
    sleep 2
done
if command -v curl >/dev/null; then
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3017/health || true)
else
    code=$(wget -q -T 5 -O /dev/null http://127.0.0.1:3017/health && echo 200 || echo fail)
fi
[ "$code" = 200 ] || { echo "FATAL: 127.0.0.1:3017/health returned $code"; exit 1; }

running=$(docker inspect -f '{{.Config.Image}}' openresearchdataplanner-prod)
echo "ok: $running healthy on 127.0.0.1:3017"
docker image prune -f >/dev/null || true
