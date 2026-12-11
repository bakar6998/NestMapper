'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Search, X } from 'lucide-react'
import { getNeighborhoods, getRecommendations } from '@/lib/api'
import NeighborhoodMap from '@/components/NeighborhoodMap'

const boroughs = [
  'All',
  'Manhattan',
  'Brooklyn',
  'Queens',
  'The Bronx',
  'Staten Island',
]

const scoreKeys = [
  ['affordability', 'Affordability'],
  ['transit', 'Transit'],
  ['safety', 'Safety'],
  ['family', 'Family'],
  ['accessibility', 'Accessibility'],
  ['convenience', 'Convenience'],
]

export default function ExplorePage() {
  return (
    <Suspense fallback={<p className="p-8">Loading Explore…</p>}>
      <ExploreFromUrl />
    </Suspense>
  )
}

function ExploreFromUrl() {
  const query = useSearchParams().toString()
  return <ExploreContent key={query} query={query} />
}

function normalizeBorough(borough: string) {
  return borough === 'Bronx' ? 'The Bronx' : borough
}

function ExploreContent({ query }: { query: string }) {
  const params = new URLSearchParams(query)
  const recommendationMode = params.has('budget')
  const budgetValue = Number(params.get('budget'))
  const budget = Number.isFinite(budgetValue) && budgetValue > 0 ? budgetValue : 3000
  const requestedBorough = normalizeBorough(params.get('borough') || 'Any')
  const resultBorough = boroughs.includes(requestedBorough) && requestedBorough !== 'All'
    ? requestedBorough
    : 'Any'

  const [neighborhoods, setNeighborhoods] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const [topMatches, setTopMatches] = useState<any[]>([])
  const [mapMatches, setMapMatches] = useState<any[]>([])
  const [hasFullScores, setHasFullScores] = useState(false)
  const [matchesLoading, setMatchesLoading] = useState(recommendationMode)
  const [matchesError, setMatchesError] = useState(false)

  const [search, setSearch] = useState('')
  const [selectedBorough, setSelectedBorough] = useState('All')
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<any>(null)
  const [selectedMatch, setSelectedMatch] = useState<any>(null)

  useEffect(() => {
    let active = true

    getNeighborhoods()
      .then((data) => {
        if (active) {
          setNeighborhoods(Array.isArray(data) ? data : [])
        }
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!recommendationMode) return

    let active = true
    const params = new URLSearchParams(query)
    const transit = Number(params.get('transit_priority') ?? 3)

    getRecommendations({
      include_all: true,
      budget,
      borough: resultBorough,
      transit_priority:
        Number.isInteger(transit) && transit >= 1 && transit <= 5 ? transit : 3,
      life_situation: params.get('life_situation') || '',
      priorities: params.getAll('priority'),
      needs_accessibility: params.get('needs_accessibility') === 'true',
      has_car: params.get('has_car') === 'true',
      has_children: params.get('has_children') === 'true',
    })
      .then((data) => {
        const recommendations = Array.isArray(data)
          ? data
          : data?.recommendations ?? data?.results

        if (!Array.isArray(recommendations)) {
          throw new Error('Invalid recommendation response')
        }

        const mapScores = Array.isArray(data?.map_scores)
          ? data.map_scores
          : recommendations

        const inBorough = (match: any) =>
          resultBorough === 'Any' ||
          normalizeBorough((match.neighborhood ?? match).borough) === resultBorough

        if (active) {
          setTopMatches(recommendations.filter(inBorough).slice(0, 5))
          setMapMatches(mapScores.filter(inBorough))
          setHasFullScores(Array.isArray(data?.map_scores))
        }
      })
      .catch(() => {
        if (active) setMatchesError(true)
      })
      .finally(() => {
        if (active) setMatchesLoading(false)
      })

    return () => {
      active = false
    }
  }, [query, recommendationMode, resultBorough, budget])

  const mapNeighborhoods = useMemo(() => {
    const inBorough = neighborhoods.filter(
      (item) => resultBorough === 'Any' || normalizeBorough(item.borough) === resultBorough
    )
    const byName = new Map(inBorough.map((item) => [item.name, item]))

    mapMatches.forEach((result) => {
      const item = result.neighborhood ?? result
      if (item.name) {
        byName.set(item.name, { ...byName.get(item.name), ...item })
      }
    })

    return [...byName.values()]
  }, [neighborhoods, mapMatches, resultBorough])

  const filteredNeighborhoods = useMemo(() => {
    return neighborhoods.filter((neighborhood) => {
      const name = neighborhood.name?.toLowerCase() || ''
      const borough = normalizeBorough(neighborhood.borough)

      return (
        name.includes(search.trim().toLowerCase()) &&
        (selectedBorough === 'All' || borough === selectedBorough)
      )
    })
  }, [neighborhoods, search, selectedBorough])

  function selectNeighborhood(neighborhood: any, match?: any) {
    setSelectedNeighborhood(neighborhood)
    setSelectedMatch(match ?? null)
  }

  function clearFilters() {
    setSearch('')
    setSelectedBorough('All')
  }

  function formatRent(neighborhood: any) {
    const rent =
      neighborhood.rent?.one_bedroom ??
      neighborhood.rent?.average_1br ??
      neighborhood.rent?.median_rent ??
      neighborhood.average_rent

    if (rent == null || rent === '') {
      return 'Rent data will appear here.'
    }

    return typeof rent === 'number' ? `$${rent.toLocaleString()}` : String(rent)
  }

  const topNames = new Set(topMatches.map((match) => (match.neighborhood ?? match).name))
  const otherMatches = mapMatches.filter(
    (match) => !topNames.has((match.neighborhood ?? match).name)
  )

  const hasActiveFilters = search.trim() !== '' || selectedBorough !== 'All'

  return (
    <main className="min-h-screen bg-background px-5 py-8 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold">Explore Neighborhoods</h1>
          <p className="mt-2 text-muted-foreground">
            {recommendationMode
              ? `Neighborhood matches in ${resultBorough === 'Any' ? 'New York City' : resultBorough}.`
              : 'Search and explore neighborhoods across New York City.'}
          </p>
        </div>

        {recommendationMode ? (
          <a href="/explore" className="mb-5 inline-block text-sm font-medium text-primary underline">
            Explore all neighborhoods
          </a>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-3 rounded-xl border bg-background px-4 py-3">
              <Search size={20} className="text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search neighborhood..."
                aria-label="Search neighborhoods"
                className="w-full bg-transparent outline-none"
              />

              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                  aria-label="Clear search"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="mb-6 flex flex-wrap items-center gap-2">
              {boroughs.map((borough) => (
                <button
                  key={borough}
                  type="button"
                  onClick={() => setSelectedBorough(borough)}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                    selectedBorough === borough
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background hover:bg-muted'
                  }`}
                >
                  {borough}
                </button>
              ))}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-1 text-sm font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear filters
                </button>
              )}
            </div>

          </>
        )}

        <div
          className={
            recommendationMode
              ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]'
              : ''
          }
        >
          <NeighborhoodMap
            neighborhoods={recommendationMode ? mapNeighborhoods : filteredNeighborhoods}
            recommendations={mapMatches}
            recommendationMode={recommendationMode}
            showFullMatchColors={hasFullScores}
            onNeighborhoodClick={selectNeighborhood}
          />

          {recommendationMode && (
            <aside className="rounded-xl border bg-card p-4">
              <h2 className="text-lg font-semibold">Top 5 matches</h2>

              {matchesLoading && (
                <p role="status" className="mt-3 text-sm">Finding matches…</p>
              )}

              {matchesError && (
                <p role="alert" className="mt-3 text-sm">
                  Matches could not load. Reload the page to try again.
                </p>
              )}

              {!matchesLoading && !matchesError && topMatches.length === 0 && (
                <p className="mt-3 text-sm text-muted-foreground">
                  No matches found for these preferences.
                </p>
              )}

              <ol className="mt-3 space-y-2">
                {topMatches.map((match, index) => {
                  const neighborhood = match.neighborhood ?? match

                  return (
                    <li key={neighborhood.id ?? neighborhood.name}>
                      <button
                        type="button"
                        className="w-full rounded-lg border p-3 text-left hover:bg-muted/40"
                        onClick={() => selectNeighborhood(neighborhood, match)}
                      >
                        <span className="block font-medium">
                          {index + 1}. {neighborhood.name}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {neighborhood.borough} · {match.match_percentage}% match
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </aside>
          )}
        </div>

        {recommendationMode && otherMatches.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-semibold">Other scored neighborhoods</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {otherMatches.map((match) => {
                const neighborhood = match.neighborhood ?? match
                return (
                  <button
                    key={neighborhood.id ?? neighborhood.name}
                    type="button"
                    onClick={() => selectNeighborhood(neighborhood, match)}
                    className="rounded-xl border p-4 text-left transition hover:bg-muted/40"
                  >
                    <span className="block font-semibold">{neighborhood.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {neighborhood.borough} · {match.match_percentage}% match
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {!recommendationMode && loading && (
          <div className="flex items-center gap-3 py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
            <span className="text-sm text-muted-foreground">
              Loading neighborhoods...
            </span>
          </div>
        )}

        {!recommendationMode && error && (
          <p className="mt-5 text-sm text-muted-foreground">
            The neighborhood list is temporarily unavailable.
          </p>
        )}

        {!recommendationMode && !loading && !error && (
          <>
            <p className="mt-6 text-sm text-muted-foreground">
              {filteredNeighborhoods.length}{' '}
              {filteredNeighborhoods.length === 1 ? 'neighborhood' : 'neighborhoods'} found
            </p>

            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredNeighborhoods.map((neighborhood) => (
                <button
                  key={neighborhood.id}
                  type="button"
                  onClick={() => selectNeighborhood(neighborhood)}
                  className="rounded-xl border p-4 text-left transition hover:bg-muted/40"
                >
                  <h2 className="text-lg font-semibold">{neighborhood.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {neighborhood.borough}
                  </p>
                </button>
              ))}
            </div>

            {filteredNeighborhoods.length === 0 && (
              <div className="py-10 text-center text-muted-foreground">
                No neighborhoods found.
              </div>
            )}
          </>
        )}
      </div>

      {selectedNeighborhood && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/30"
          onClick={() => setSelectedNeighborhood(null)}
        >
          <div
            className="h-full w-full max-w-md overflow-y-auto bg-background p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-start justify-between">
              <div>
                <h2 className="text-2xl font-bold">{selectedNeighborhood.name}</h2>
                <p className="mt-1 text-muted-foreground">
                  {selectedNeighborhood.borough}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedNeighborhood(null)}
                className="rounded-lg border p-2 hover:bg-muted"
                aria-label="Close neighborhood details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-6">
              {recommendationMode && (
                <div className="rounded-xl border p-4">
                  <h3 className="font-semibold">
                    {selectedMatch?.match_percentage != null
                      ? `${selectedMatch.match_percentage}% match`
                      : 'Not scored yet'}
                  </h3>

                  {selectedMatch?.match_percentage != null && (
                    <>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Your monthly budget · ${budget.toLocaleString('en-US')}
                      </p>
                      <h4 className="mt-4 text-sm font-semibold">Reasons for this score</h4>
                      {Array.isArray(selectedMatch.reasons) && selectedMatch.reasons.length > 0 ? (
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                          {selectedMatch.reasons.map((reason: string, index: number) => (
                            <li key={index}>{reason}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-muted-foreground">No reasons available.</p>
                      )}
                    </>
                  )}
                </div>
              )}

              <div>
                <h3 className="mb-3 font-semibold">Neighborhood Scores</h3>
                <div className="space-y-4">
                  {scoreKeys.map(([key, label]) => {
                    const rawValue =
                      selectedNeighborhood.scores?.[`${key}_score`] ??
                      selectedNeighborhood.scores?.[key] ??
                      selectedNeighborhood[`${key}_score`]

                    if (rawValue == null || rawValue === '') {
                      return (
                        <div key={key} className="flex justify-between text-sm">
                          <span>{label}</span>
                          <span className="text-muted-foreground">Unavailable</span>
                        </div>
                      )
                    }

                    const value = Number(rawValue) || 0
                    const percentage = Math.min(Math.max(value * 10, 0), 100)

                    return (
                      <div key={key}>
                        <div className="mb-1 flex justify-between text-sm">
                          <span>{label}</span>
                          <span>{value}/10</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="rounded-xl border p-4">
                <h3 className="font-semibold">{recommendationMode ? 'Monthly rent' : 'Rent'}</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {recommendationMode && selectedNeighborhood.rent?.one_bedroom != null
                    ? `1 bedroom · ${formatRent(selectedNeighborhood)}`
                    : formatRent(selectedNeighborhood)}
                </p>
              </div>

              <div className="rounded-xl border p-4">
                <h3 className="font-semibold">Transit</h3>
                {recommendationMode && (
                  selectedNeighborhood.transit?.nearest_station ||
                  selectedNeighborhood.transit?.subway_lines
                ) ? (
                  <dl className="mt-2 space-y-2 text-sm">
                    {selectedNeighborhood.transit.nearest_station && (
                      <div>
                        <dt className="font-medium">Nearest subway station</dt>
                        <dd className="text-muted-foreground">{selectedNeighborhood.transit.nearest_station}</dd>
                      </div>
                    )}
                    {selectedNeighborhood.transit.subway_lines && (
                      <div>
                        <dt className="font-medium">Subway lines</dt>
                        <dd className="text-muted-foreground">
                          {[selectedNeighborhood.transit.subway_lines].flat().join(', ')}
                        </dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {selectedNeighborhood.transit?.description ||
                      selectedNeighborhood.transit_info ||
                      'Transit information will appear here.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}