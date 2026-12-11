'use client'

import { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'

type NeighborhoodMapProps = {
  neighborhoods?: any[]
  recommendations?: any[]
  recommendationMode?: boolean
  showFullMatchColors?: boolean
  onNeighborhoodClick?: (neighborhood: any, recommendation?: any) => void
}

type ScoreLayer = 'overall' | 'rent' | 'safety' | 'transit' | 'accessibility'

type GeoJsonFeature = {
  type: 'Feature'
  properties?: Record<string, any>
  geometry?: {
    type: string
    coordinates: any
  }
}

type GeoJsonCollection = {
  type: 'FeatureCollection'
  features: GeoJsonFeature[]
}

const emptyRecommendations: any[] = []
const unscoredColor = '#9ca3af'

// Map GeoJSON NTA names to the names used by the neighborhood API.
const neighborhoodAliases: Record<string, string> = {
  'Astoria (Central)': 'Astoria',
  'Astoria (North)-Ditmars-Steinway': 'Astoria',
  'Old Astoria-Hallets Point': 'Astoria',
  'Astoria (East)-Woodside (North)': 'Astoria',
  'Bushwick (East)': 'Bushwick',
  'Bushwick (West)': 'Bushwick',
  'Chelsea-Hudson Yards': 'Chelsea',
  'Chinatown-Two Bridges': 'Chinatown',
  'Crown Heights (North)': 'Crown Heights',
  'Crown Heights (South)': 'Crown Heights',
  'East Flushing': 'Flushing',
  'East Williamsburg': 'Williamsburg',
  'Financial District-Battery Park City': 'Financial District',
  'Flushing-Willets Point': 'Flushing',
  'Fordham Heights': 'Fordham',
  'Harlem (North)': 'Harlem',
  'Harlem (South)': 'Harlem',
  'Manhattanville-West Harlem': 'Harlem',
  'Long Island City-Hunters Point': 'Long Island City',
  'Mott Haven-Port Morris': 'Mott Haven',
  'New Dorp-Midland Beach': 'New Dorp',
  'Queensbridge-Ravenswood-Dutch Kills': 'Queensbridge',
  'Riverdale-Spuyten Duyvil': 'Riverdale',
  'SoHo-Little Italy-Hudson Square': 'SoHo',
  'South Williamsburg': 'Williamsburg',
  'St. George-New Brighton': 'St. George',
  'Tompkinsville-Stapleton-Clifton-Fox Hills': 'Stapleton',
  'Tottenville-Charleston': 'Tottenville',
  'Tribeca-Civic Center': 'Tribeca',
  'University Heights (North)-Fordham': 'Fordham',
  'Upper West Side (Central)': 'Upper West Side',
  'Upper West Side-Lincoln Square': 'Upper West Side',
  'Upper West Side-Manhattan Valley': 'Upper West Side',
  'Washington Heights (North)': 'Washington Heights',
  'Washington Heights (South)': 'Washington Heights',
}

const scoreLayers: { key: ScoreLayer; label: string }[] = [
  { key: 'overall', label: 'Overall' },
  { key: 'rent', label: 'Rent' },
  { key: 'safety', label: 'Safety' },
  { key: 'transit', label: 'Transit' },
  { key: 'accessibility', label: 'Accessibility' },
]

function getFeatureName(feature: GeoJsonFeature) {
  const properties = feature.properties || {}

  return (
    properties.NTAName ||
    properties.ntaname ||
    properties.name ||
    properties.NTA2020 ||
    ''
  )
}

function getMappedName(feature: GeoJsonFeature) {
  const name = getFeatureName(feature)
  return neighborhoodAliases[name] ?? name
}

function normalizeName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function collectCoordinates(coordinates: any, points: number[][] = []) {
  if (
    Array.isArray(coordinates) &&
    typeof coordinates[0] === 'number' &&
    typeof coordinates[1] === 'number'
  ) {
    points.push(coordinates)
    return points
  }

  if (Array.isArray(coordinates)) {
    coordinates.forEach((item) => collectCoordinates(item, points))
  }

  return points
}

function getFeatureCenter(feature: GeoJsonFeature) {
  if (!feature.geometry?.coordinates) return null

  const points = collectCoordinates(feature.geometry.coordinates)
  if (points.length === 0) return null

  let minLng = Infinity
  let maxLng = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity

  points.forEach(([lng, lat]) => {
    minLng = Math.min(minLng, lng)
    maxLng = Math.max(maxLng, lng)
    minLat = Math.min(minLat, lat)
    maxLat = Math.max(maxLat, lat)
  })

  return {
    lng: (minLng + maxLng) / 2,
    lat: (minLat + maxLat) / 2,
  }
}

function getMatchPercentage(match: any): number | null {
  const raw = match?.match_percentage
  if (raw == null || raw === '') return null

  const percentage = Number(raw)
  return Number.isFinite(percentage) && percentage >= 0 && percentage <= 100
    ? percentage
    : null
}

function getMatchColor(match: any, topFiveOnly: boolean) {
  const percentage = getMatchPercentage(match)

  if (percentage === null) return unscoredColor
  if (topFiveOnly || percentage >= 75) return '#059669'
  if (percentage >= 60) return '#f59e0b'
  return '#ef4444'
}

function getNeighborhoodScore(neighborhood: any, layer: ScoreLayer) {
  const scores = neighborhood?.scores || {}

  if (layer === 'rent') {
    return Number(
      scores.rent_score ??
        scores.affordability_score ??
        neighborhood.rent_score ??
        neighborhood.affordability_score ??
        0
    )
  }

  if (layer !== 'overall') {
    const key = `${layer}_score`
    return Number(scores[key] ?? neighborhood[key] ?? 0)
  }

  const values = [
    'affordability',
    'transit',
    'safety',
    'family',
    'accessibility',
    'convenience',
  ]
    .map((category) => {
      const key = `${category}_score`
      return Number(scores[key] ?? neighborhood[key])
    })
    .filter((value) => Number.isFinite(value) && value > 0)

  if (values.length === 0) return 0

  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function getScoreColor(score: number) {
  if (score <= 0) return '#6b7280'
  if (score < 4) return '#ef4444'
  if (score < 6) return '#f59e0b'
  if (score < 8) return '#22c55e'
  return '#059669'
}

export default function NeighborhoodMap({
  neighborhoods = [],
  recommendations = emptyRecommendations,
  recommendationMode = recommendations.length > 0,
  showFullMatchColors = recommendations.length > 5,
  onNeighborhoodClick,
}: NeighborhoodMapProps) {
  const mapContainer = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const geojsonRef = useRef<GeoJsonCollection | null>(null)
  const markersRef = useRef<mapboxgl.Marker[]>([])
  const neighborhoodsRef = useRef(neighborhoods)
  const recommendationsRef = useRef(recommendations)
  const recommendationModeRef = useRef(recommendationMode)
  const showFullMatchColorsRef = useRef(showFullMatchColors)
  const onNeighborhoodClickRef = useRef(onNeighborhoodClick)

  const [selectedLayer, setSelectedLayer] = useState<ScoreLayer>('overall')
  const [minimumScore, setMinimumScore] = useState(0)
  const selectedLayerRef = useRef(selectedLayer)
  const minimumScoreRef = useRef(minimumScore)

  useEffect(() => {
    onNeighborhoodClickRef.current = onNeighborhoodClick
  }, [onNeighborhoodClick])

  useEffect(() => {
    selectedLayerRef.current = selectedLayer
    updateMapScores()
  }, [selectedLayer])

  useEffect(() => {
    minimumScoreRef.current = minimumScore
    updateMapScores()
  }, [minimumScore])

  useEffect(() => {
    neighborhoodsRef.current = neighborhoods
    recommendationsRef.current = recommendations
    recommendationModeRef.current = recommendationMode
    showFullMatchColorsRef.current = showFullMatchColors

    const map = mapRef.current
    if (map && geojsonRef.current && map.getSource('neighborhoods')) {
      addNeighborhoodMarkers(map, geojsonRef.current, neighborhoodsRef.current)
      updateMapScores()
    }
  }, [neighborhoods, recommendations, recommendationMode, showFullMatchColors])

  function getRecommendationIndex(neighborhood: any) {
    return recommendationsRef.current.findIndex((result) => {
      const match = result?.neighborhood ?? result

      if (match?.id != null && neighborhood.id != null) {
        return String(match.id) === String(neighborhood.id)
      }

      const name = normalizeName(match?.name ?? '')
      return name !== '' && name === normalizeName(neighborhood.name ?? '')
    })
  }

  function getPolygonNeighborhood(feature: GeoJsonFeature) {
    const name = normalizeName(getMappedName(feature))
    return neighborhoodsRef.current.find(
      (item) => normalizeName(item?.name ?? '') === name
    )
  }

  function selectNeighborhood(neighborhood: any) {
    const index = getRecommendationIndex(neighborhood)
    onNeighborhoodClickRef.current?.(
      neighborhood,
      recommendationsRef.current[index]
    )
  }

  function clearMarkers() {
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current = []
  }

  function buildScoreGeoJson() {
    const original = geojsonRef.current
    if (!original) return null

    const layer = selectedLayerRef.current
    const minScore = minimumScoreRef.current

    const features = original.features.map((feature) => {
      const neighborhood = getPolygonNeighborhood(feature)
      const score = neighborhood ? getNeighborhoodScore(neighborhood, layer) : 0
      const visible = score === 0 || score >= minScore
      let color = visible ? getScoreColor(score) : '#d1d5db'
      let opacity = visible ? (score > 0 ? 0.7 : 0.55) : 0.15

      if (recommendationModeRef.current) {
        const results = recommendationsRef.current
        const match = neighborhood && results[getRecommendationIndex(neighborhood)]

        color = getMatchColor(match, !showFullMatchColorsRef.current)
        opacity = color === unscoredColor ? 0.35 : 0.75
      }

      return {
        ...feature,
        properties: {
          ...feature.properties,
          nestMapperScore: score,
          nestMapperColor: color,
          nestMapperOpacity: opacity,
        },
      }
    })

    return { ...original, features }
  }

  function updateMapScores() {
    const map = mapRef.current
    if (!map || !geojsonRef.current) return

    const source = map.getSource('neighborhoods') as mapboxgl.GeoJSONSource | undefined
    const updated = buildScoreGeoJson()
    if (!source || !updated) return

    source.setData(updated as any)

    if (map.getLayer('neighborhood-fill')) {
      map.setPaintProperty('neighborhood-fill', 'fill-color', ['get', 'nestMapperColor'])
      map.setPaintProperty('neighborhood-fill', 'fill-opacity', ['get', 'nestMapperOpacity'])
    }
  }

  function addNeighborhoodMarkers(
    map: mapboxgl.Map,
    geojson: GeoJsonCollection,
    neighborhoodList: any[]
  ) {
    clearMarkers()
    if (!Array.isArray(neighborhoodList)) return

    neighborhoodList.forEach((neighborhood) => {
      const neighborhoodName = neighborhood?.name || ''
      if (!neighborhoodName) return

      const normalizedName = normalizeName(neighborhoodName)
      const matchingFeature =
        geojson.features.find(
          (feature) => normalizeName(getFeatureName(feature)) === normalizedName
        ) ??
        geojson.features.find(
          (feature) => normalizeName(getMappedName(feature)) === normalizedName
        )

      const longitude = Number(neighborhood.longitude)
      const latitude = Number(neighborhood.latitude)
      const hasCoordinates =
        neighborhood.longitude != null &&
        neighborhood.latitude != null &&
        Number.isFinite(longitude) &&
        Number.isFinite(latitude) &&
        Math.abs(longitude) <= 180 &&
        Math.abs(latitude) <= 90

      const center = hasCoordinates
        ? { lng: longitude, lat: latitude }
        : matchingFeature && getFeatureCenter(matchingFeature)

      if (!center) return

      const score = getNeighborhoodScore(neighborhood, selectedLayerRef.current)
      const index = getRecommendationIndex(neighborhood)
      const results = recommendationsRef.current
      const markerColor = recommendationModeRef.current
        ? getMatchColor(results[index], !showFullMatchColorsRef.current)
        : score > 0
          ? getScoreColor(score)
          : '#2563eb'

      const popupContent = document.createElement('div')
      const name = document.createElement('strong')
      name.textContent = neighborhoodName
      popupContent.append(name)

      const borough = document.createElement('div')
      borough.textContent = neighborhood.borough || 'New York City'
      popupContent.append(borough)

      if (!showFullMatchColorsRef.current && index >= 0 && index < 5) {
        const rank = document.createElement('div')
        rank.textContent = `Match #${index + 1}`
        popupContent.append(rank)
      }

      const percentage = getMatchPercentage(results[index])
      if (recommendationModeRef.current) {
        const matchText = document.createElement('div')
        matchText.textContent = percentage === null ? 'Not scored yet' : `${percentage}% match`
        popupContent.append(matchText)
      } else if (score > 0) {
        const scoreText = document.createElement('div')
        scoreText.textContent = `Score: ${score.toFixed(1)}/10`
        popupContent.append(scoreText)
      }

      if (neighborhood.rent?.one_bedroom) {
        const rent = document.createElement('div')
        rent.textContent = `1BR Rent: $${Number(neighborhood.rent.one_bedroom).toLocaleString()}`
        popupContent.append(rent)
      }

      const popup = new mapboxgl.Popup({ offset: 20 }).setDOMContent(popupContent)
      const marker = new mapboxgl.Marker({ color: markerColor })
        .setLngLat([center.lng, center.lat])
        .setPopup(popup)
        .addTo(map)

      marker.getElement().addEventListener('click', () => {
        selectNeighborhood(neighborhood)
      })

      markersRef.current.push(marker)
    })
  }

  useEffect(() => {
    if (!mapContainer.current) return

    const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
    if (!token) {
      console.error('Mapbox token is missing.')
      return
    }

    mapboxgl.accessToken = token
    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/light-v11',
      center: [-73.98, 40.72],
      zoom: 9.5,
    })

    mapRef.current = map
    map.addControl(new mapboxgl.NavigationControl(), 'top-right')

    map.on('load', async () => {
      try {
        const response = await fetch('/nyc-neighborhoods.geojson')
        const geojson = (await response.json()) as GeoJsonCollection
        if (mapRef.current !== map) return

        geojsonRef.current = geojson
        const initialData = buildScoreGeoJson()

        map.addSource('neighborhoods', {
          type: 'geojson',
          data: initialData as any,
        })

        map.addLayer({
          id: 'neighborhood-fill',
          type: 'fill',
          source: 'neighborhoods',
          paint: {
            'fill-color': ['get', 'nestMapperColor'],
            'fill-opacity': ['get', 'nestMapperOpacity'],
          },
        })

        map.addLayer({
          id: 'neighborhood-outline',
          type: 'line',
          source: 'neighborhoods',
          paint: {
            'line-color': '#ffffff',
            'line-width': 1.5,
            'line-opacity': 0.95,
          },
        })

        const hoverPopup = new mapboxgl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 10,
        })

        map.on('mousemove', 'neighborhood-fill', (event) => {
          const feature = event.features?.[0] as GeoJsonFeature | undefined
          if (!feature) return

          map.getCanvas().style.cursor = 'pointer'
          const name = getFeatureName(feature) || 'NYC Neighborhood'

          if (recommendationModeRef.current) {
            const neighborhood = getPolygonNeighborhood(feature)
            if (!neighborhood) {
              map.getCanvas().style.cursor = ''
              hoverPopup.remove()
              return
            }

            const match = recommendationsRef.current[getRecommendationIndex(neighborhood)]
            const percentage = getMatchPercentage(match)
            const label = percentage === null ? 'Not scored yet' : `${percentage}% match`

            hoverPopup.setLngLat(event.lngLat).setText(`${name}: ${label}`).addTo(map)
            return
          }

          const score = Number(feature.properties?.nestMapperScore) || 0
          const label = score > 0 ? `${name} · Score: ${score.toFixed(1)}/10` : name
          hoverPopup.setLngLat(event.lngLat).setText(label).addTo(map)
        })

        map.on('mouseleave', 'neighborhood-fill', () => {
          map.getCanvas().style.cursor = ''
          hoverPopup.remove()
        })

        map.on('click', 'neighborhood-fill', (event) => {
          const feature = event.features?.[0] as GeoJsonFeature | undefined
          if (!feature) return

          const name = getFeatureName(feature) || 'NYC Neighborhood'
          const neighborhood = getPolygonNeighborhood(feature)

          if (neighborhood && onNeighborhoodClickRef.current) {
            hoverPopup.remove()
            selectNeighborhood(neighborhood)
            return
          }

          if (recommendationModeRef.current) return

          const score = Number(feature.properties?.nestMapperScore) || 0
          const label = score > 0
            ? `${selectedLayerRef.current} score: ${score.toFixed(1)}/10`
            : 'Score data will appear when the backend is connected.'

          new mapboxgl.Popup()
            .setLngLat(event.lngLat)
            .setText(`${name} · ${label}`)
            .addTo(map)
        })

        addNeighborhoodMarkers(map, geojson, neighborhoodsRef.current)
      } catch (error) {
        console.error('Failed to load neighborhood boundaries:', error)
      }
    })

    return () => {
      clearMarkers()
      map.remove()
      mapRef.current = null
    }
  }, [])

  return (
    <div className="overflow-hidden rounded-2xl border bg-muted">
      {!recommendationMode && (
        <div className="border-b bg-background p-4">
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-sm font-semibold">Map Score Layer</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Change the map based on different neighborhood scores.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {scoreLayers.map((layer) => (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => setSelectedLayer(layer.key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    selectedLayer === layer.key
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background hover:bg-muted'
                  }`}
                >
                  {layer.label}
                </button>
              ))}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium">Minimum score</span>
                <strong>{minimumScore}/10</strong>
              </div>
              <input
                type="range"
                min="0"
                max="10"
                step="1"
                value={minimumScore}
                onChange={(event) => setMinimumScore(Number(event.target.value))}
                className="w-full"
                aria-label="Minimum neighborhood score"
              />
            </div>
          </div>
        </div>
      )}

      <div className="relative">
        <div ref={mapContainer} className="h-[500px] w-full" />

        <div className="absolute bottom-4 left-4 z-10 rounded-lg border bg-background/95 px-3 py-2 text-xs shadow-sm">
          <div className="mb-2 font-semibold">
            {recommendationMode ? 'Match legend' : 'Score Legend'}
          </div>

          {recommendationMode ? (
            <div className="space-y-1 text-muted-foreground">
              <p>
                <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-emerald-600" />
                {showFullMatchColors ? 'High match (75%+)' : 'Top matches'}
              </p>
              {showFullMatchColors && (
                <>
                  <p>
                    <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-amber-500" />
                    Medium match (60% to under 75%)
                  </p>
                  <p>
                    <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-red-500" />
                    Low match (below 60%)
                  </p>
                </>
              )}
              <p>
                <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-gray-400" />
                Unscored or outside selected borough
              </p>
            </div>
          ) : (
            <div className="space-y-1 text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-gray-500" />
                No score data
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-red-500" />
                Low score
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-amber-500" />
                Medium score
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-green-500" />
                Good score
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm bg-emerald-600" />
                High score
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}