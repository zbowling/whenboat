# The router's image: Valhalla with one region's road network, cut from an
# OpenStreetMap extract while the image is built. Nothing is downloaded when
# the container runs. See docs/domain/travel-router.md.
FROM python:3.13-slim-bookworm AS valhalla
# The pyvalhalla wheel carries the Valhalla tools and the service binary.
RUN pip install --no-cache-dir pyvalhalla==3.9.3
WORKDIR /data
RUN valhalla_build_config \
      --mjolnir-tile-dir /data/tiles \
      --mjolnir-tile-extract /data/tiles.tar \
      --mjolnir-timezone "" \
      --mjolnir-admin "" \
      --service-limits-allow-hard-exclusions true \
      > /data/valhalla.json

FROM valhalla AS tiles
# The extract the network is cut from, and the box kept: west,south,east,north
# (src/lib/router/query.ts ROUTER_BBOX).
ARG OSM_URL=https://download.geofabrik.de/north-america/us/california/norcal-latest.osm.pbf
ARG BBOX=-122.75,37.2,-121.6,38.5
# The day the map was taken. A build reuses its cached map until this changes.
ARG MAP_DATE=2026-12-28
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl osmium-tool \
 && rm -rf /var/lib/apt/lists/*
RUN echo "map taken $MAP_DATE" \
 && curl -fsSL -o /tmp/extract.osm.pbf "$OSM_URL" \
 && osmium extract --bbox "$BBOX" --output /tmp/area.osm.pbf /tmp/extract.osm.pbf \
 && rm /tmp/extract.osm.pbf \
 && valhalla_build_tiles -c /data/valhalla.json /tmp/area.osm.pbf \
 && valhalla_build_extract -c /data/valhalla.json --overwrite \
 && rm -rf /data/tiles /tmp/area.osm.pbf

FROM valhalla
COPY --from=tiles /data/tiles.tar /data/tiles.tar
EXPOSE 8002
# One worker: the instance has a quarter of a vCPU (src/router/index.ts).
CMD ["valhalla_service", "/data/valhalla.json", "1"]
