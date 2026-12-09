"use client"

import { useEffect, useRef } from "react"
import type { Map as MlMap, GeoJSONSource, Popup } from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"

import type { MapPoint } from "@/lib/types"

// One ramp for dots and clusters, so a color means the same signal everywhere.
const SIGNAL_RAMP = [0, "#6f8f8b", 25, "#c6a15b", 50, "#d85a2a", 75, "#8d3418"] as const

export function MapView({ points, focusBin = "" }: { points: MapPoint[]; focusBin?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = ref.current
    if (!container) return
    let map: MlMap | null = null
    let cancelled = false
    const popups: Popup[] = []
    let resizeObserver: ResizeObserver | null = null
    // Framing waits until the map has a real size: it can start hidden behind the phone List/Map switch.
    let frame: (() => void) | null = null
    let framed = false
    const frameWhenVisible = () => {
      if (framed || !frame || !ref.current || ref.current.clientWidth === 0) return
      framed = true
      frame()
    }

    ;(async () => {
      const maplibregl = await import("maplibre-gl")
      if (cancelled || !ref.current) return
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs")
      map = new maplibregl.Map({
        container: ref.current,
        style: "https://tiles.openfreemap.org/styles/positron",
        center: [-73.97, 40.73],
        zoom: 11,
      })
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right")
      // The map can start hidden (the phone List/Map switch); redraw when its box changes size.
      resizeObserver = new ResizeObserver(() => {
        map?.resize()
        frameWhenVisible()
      })
      resizeObserver.observe(ref.current)

      map.on("load", () => {
        if (!map) return
        map.addSource("buildings", {
          type: "geojson",
          cluster: points.length > 40,
          clusterRadius: 42,
          clusterMaxZoom: 14,
          clusterProperties: { riskSum: ["+", ["get", "risk"]] },
          data: {
            type: "FeatureCollection",
            features: points.map((point) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: [point.lng, point.lat] },
              properties: {
                bin: point.bin,
                risk: point.risk,
                address: point.address,
                openViolations: point.openViolations,
              },
            })),
          },
        })
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "buildings",
          filter: ["has", "point_count"],
          paint: {
            // Average delay signal of the buildings in the cluster.
            "circle-color": [
              "interpolate",
              ["linear"],
              ["/", ["get", "riskSum"], ["get", "point_count"]],
              ...SIGNAL_RAMP,
            ],
            "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 80, 24],
            "circle-opacity": 0.92,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#faf7f0",
          },
        })
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "buildings",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 11,
          },
          paint: {
            // Dark numbers on the lighter low-signal colors, light numbers on the darker ones.
            "text-color": ["case", ["<", ["/", ["get", "riskSum"], ["get", "point_count"]], 40], "#1c1915", "#faf7f0"],
          },
        })
        map.addLayer({
          id: "unclustered",
          type: "circle",
          source: "buildings",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": ["interpolate", ["linear"], ["get", "risk"], ...SIGNAL_RAMP],
            "circle-radius": ["case", ["==", ["get", "bin"], focusBin], 8, 5.5],
            "circle-stroke-width": ["case", ["==", ["get", "bin"], focusBin], 2.5, 1],
            "circle-stroke-color": "#1c1915",
          },
        })

        map.on("click", "clusters", async (event) => {
          const feature = event.features?.[0]
          if (!feature || !map) return
          const source = map.getSource("buildings") as GeoJSONSource
          const clusterId = feature.properties?.cluster_id as number
          const zoom = await source.getClusterExpansionZoom(clusterId)
          const geometry = feature.geometry as { type: "Point"; coordinates: [number, number] }
          map.easeTo({ center: geometry.coordinates, zoom })
        })

        map.on("click", "unclustered", (event) => {
          const feature = event.features?.[0]
          if (!feature || !map) return
          const props = feature.properties || {}
          const geometry = feature.geometry as { type: "Point"; coordinates: [number, number] }
          const root = document.createElement("div")
          const title = document.createElement("p")
          title.style.fontWeight = "600"
          title.style.margin = "0 0 4px"
          title.textContent = String(props.address || "Building")
          const detail = document.createElement("p")
          detail.style.margin = "0 0 6px"
          detail.textContent = `${props.risk} delay signal · ${props.openViolations} open violations`
          const link = document.createElement("a")
          link.href = `/building/${props.bin}`
          link.textContent = "Open profile"
          link.style.color = "#0f6b64"
          root.append(title, detail, link)
          const popup = new maplibregl.Popup({ offset: 12, closeButton: true })
            .setLngLat(geometry.coordinates)
            .setDOMContent(root)
            .addTo(map)
          popups.push(popup)
        })

        for (const layer of ["clusters", "unclustered"]) {
          map.on("mouseenter", layer, () => {
            map!.getCanvas().style.cursor = "pointer"
          })
          map.on("mouseleave", layer, () => {
            map!.getCanvas().style.cursor = ""
          })
        }

        if (points.length) {
          // St. George sits far southwest of the other study ZIPs, and fitting it in
          // pulls most of New Jersey into view. Frame the rest of the city first; the
          // Staten Island cluster is one zoom out, and a Staten Island filter frames it alone.
          const inView = focusBin
            ? points
            : points.some((point) => point.borough !== "Staten Island")
              ? points.filter((point) => point.borough !== "Staten Island")
              : points
          const bounds = new maplibregl.LngLatBounds()
          for (const point of inView) bounds.extend([point.lng, point.lat])
          frame = () => map?.fitBounds(bounds, { padding: 40, maxZoom: focusBin ? 15 : 13, duration: 0 })
          frameWhenVisible()
        }
      })
    })()

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
      for (const popup of popups) popup.remove()
      map?.remove()
    }
  }, [points, focusBin])

  return (
    <div className="relative h-full min-h-80 overflow-hidden rounded-xl bg-[#e7e0d2] ring-1 ring-[#d9d1c3]">
      <div ref={ref} className="h-full min-h-80 w-full" />
      <div className="pointer-events-none absolute top-3 left-3 rounded-lg bg-[#faf7f0]/95 px-3 py-2 text-xs text-[#1c1915] shadow-sm">
        <span className="mr-2">Delay signal</span>
        <span
          className="inline-block h-2 w-20 rounded-full align-middle"
          style={{ background: "linear-gradient(to right, #6f8f8b, #c6a15b, #d85a2a, #8d3418)" }}
        />
        <span className="ml-2 text-[#5e574c]">quiet to high</span>
        <span className="mt-1 block text-[#5e574c]">Numbered circles show their buildings&apos; average.</span>
      </div>
      {points.length === 0 ? (
        <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-[#5e574c]">
          None of these buildings have coordinates in the permit extract.
        </p>
      ) : null}
    </div>
  )
}
