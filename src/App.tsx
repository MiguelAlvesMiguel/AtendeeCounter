import { useState, useEffect, useCallback, useRef } from 'react'
import { ShaderAnimation } from './components/ui/shader-animation'
import { RainbowButton } from './components/ui/rainbow-button'
import { Globe, Users, MapPin, TrendingUp, Loader2, Sparkles, Zap, Download, Upload, RefreshCw } from 'lucide-react'
import './App.css'
import { io, Socket } from 'socket.io-client'

interface CountryStat {
  country: string
  count: number
}

interface LiveProgress {
  page: number
  pageCount: number
  totalAttendees: number
  totalCountries: number
  newCountries: string[]
  topCountries: CountryStat[]
  latestAttendees: Array<{name: string, country: string, company: string}>
}

interface CachedData {
  stats: CountryStat[]
  timestamp: number
  totalAttendees: number
}

function App() {
  const [countryStats, setCountryStats] = useState<CountryStat[]>([])
  const [loading, setLoading] = useState(false)
  const [totalAttendees, setTotalAttendees] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [debugLog, setDebugLog] = useState<string[]>([])
  const [isLiveFetching, setIsLiveFetching] = useState(false)
  const [liveProgress, setLiveProgress] = useState<LiveProgress | null>(null)
  const [statusMessage, setStatusMessage] = useState('')
  const [milestone, setMilestone] = useState<{message: string, count: number} | null>(null)
  const [socket, setSocket] = useState<Socket | null>(null)
  const [lastFetchTime, setLastFetchTime] = useState<Date | null>(null)
  const hasLoadedCache = useRef(false)

  // Stable addDebugLog using useCallback
  const addDebugLog = useCallback((message: string) => {
    console.log(message)
    setDebugLog(prev => [...prev.slice(-20), `[${new Date().toLocaleTimeString()}] ${message}`])
  }, [])

  // Load cached data on mount
  useEffect(() => {
    if (!hasLoadedCache.current) {
      hasLoadedCache.current = true
      
      const cached = localStorage.getItem('websummit_data')
      if (cached) {
        try {
          const data: CachedData = JSON.parse(cached)
          setCountryStats(data.stats)
          setTotalAttendees(data.totalAttendees)
          setLastFetchTime(new Date(data.timestamp))
          addDebugLog(`✅ Loaded cached data from ${new Date(data.timestamp).toLocaleString()}`)
        } catch (e) {
          addDebugLog('⚠️ Failed to load cached data')
        }
      } else {
        addDebugLog('ℹ️ No cached data found. Click "Start Live Data Collection" to fetch!')
      }
    }
  }, [addDebugLog])

  // Socket.IO connection for live fetching
  useEffect(() => {
    const newSocket = io('http://localhost:5000')
    setSocket(newSocket)

    newSocket.on('connected', (data) => {
      addDebugLog(data.message)
    })

    newSocket.on('fetch_started', (data) => {
      addDebugLog(data.message)
      setIsLiveFetching(true)
      setLoading(false)
    })

    newSocket.on('status', (data) => {
      setStatusMessage(data.message)
      addDebugLog(data.message)
    })

    newSocket.on('progress', (data: LiveProgress) => {
      setLiveProgress(data)
      setTotalAttendees(data.totalAttendees)
      
      // Update top countries
      if (data.topCountries.length > 0) {
        setCountryStats(data.topCountries)
      }
      
      addDebugLog(`📊 ${data.totalAttendees} attendees from ${data.totalCountries} countries`)
    })

    newSocket.on('milestone', (data) => {
      setMilestone(data)
      addDebugLog(data.message)
      
      // Clear milestone after 3 seconds
      setTimeout(() => setMilestone(null), 3000)
    })

    newSocket.on('fetch_complete', (data) => {
      setIsLiveFetching(false)
      setCountryStats(data.countryStats)
      setTotalAttendees(data.totalAttendees)
      
      // Cache the data
      const timestamp = Date.now()
      setLastFetchTime(new Date(timestamp))
      const cachedData: CachedData = {
        stats: data.countryStats,
        totalAttendees: data.totalAttendees,
        timestamp
      }
      localStorage.setItem('websummit_data', JSON.stringify(cachedData))
      
      addDebugLog(`✅ Fetch complete! ${data.totalAttendees} attendees from ${data.totalCountries} countries`)
      addDebugLog(`💾 Data cached at ${new Date(timestamp).toLocaleString()}`)
    })

    return () => {
      newSocket.close()
    }
  }, [addDebugLog])

  const startLiveFetch = () => {
    if (socket) {
      setCountryStats([])
      setTotalAttendees(0)
      setLiveProgress(null)
      socket.emit('start_fetch')
      setIsLiveFetching(true)
      setLoading(false)
      addDebugLog('🚀 Starting live data collection...')
    }
  }

  const exportToCSV = () => {
    if (countryStats.length === 0) {
      addDebugLog('❌ No data to export')
      return
    }

    const csvHeader = 'Country,Count,Percentage\n'
    const csvRows = countryStats.map(stat => 
      `"${stat.country}",${stat.count},${((stat.count / totalAttendees) * 100).toFixed(2)}%`
    ).join('\n')
    
    const csv = csvHeader + csvRows
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `websummit-lis25-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
    
    addDebugLog(`📥 Exported ${countryStats.length} countries to CSV`)
  }

  const importFromCSV = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string
        const lines = text.split('\n').slice(1) // Skip header
        const stats: CountryStat[] = []
        
        for (const line of lines) {
          if (line.trim()) {
            const match = line.match(/"([^"]+)",(\d+)/)
            if (match) {
              stats.push({ country: match[1], count: parseInt(match[2]) })
            }
          }
        }
        
        if (stats.length > 0) {
          setCountryStats(stats)
          const total = stats.reduce((sum, s) => sum + s.count, 0)
          setTotalAttendees(total)
          
          // Cache imported data
          const timestamp = Date.now()
          setLastFetchTime(new Date(timestamp))
          localStorage.setItem('websummit_data', JSON.stringify({
            stats,
            totalAttendees: total,
            timestamp
          }))
          
          addDebugLog(`📤 Imported ${stats.length} countries from CSV (${total} attendees)`)
        }
      } catch (err) {
        addDebugLog('❌ Failed to parse CSV file')
      }
    }
    reader.readAsText(file)
  }

  const clearCache = () => {
    localStorage.removeItem('websummit_data')
    setCountryStats([])
    setTotalAttendees(0)
    setLastFetchTime(null)
    addDebugLog('🗑️ Cache cleared')
  }

  const displayedStats = showAll ? countryStats : countryStats.slice(0, 20)
  const topCountry = countryStats[0]

  return (
    <div className="relative w-full min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Shader Background - subtle and small */}
      <div className="fixed top-0 right-0 w-64 h-64 opacity-30 z-0 overflow-hidden rounded-bl-full blur-sm">
        <ShaderAnimation />
      </div>
      <div className="fixed bottom-0 left-0 w-64 h-64 opacity-30 z-0 overflow-hidden rounded-tr-full blur-sm">
        <ShaderAnimation />
      </div>

      {/* Content Overlay */}
      <div className="relative z-10 w-full min-h-screen flex flex-col p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl w-full mx-auto bg-slate-900/60 backdrop-blur-xl rounded-3xl border border-slate-700/50 shadow-2xl p-6 sm:p-8 lg:p-12">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="flex items-center justify-center gap-3 mb-4">
              <Globe className="w-12 h-12 text-blue-400 animate-pulse" />
              <h1 className="text-5xl font-bold text-white tracking-tight">
                WebSummit Lisbon 2025
              </h1>
            </div>
            <p className="text-xl text-gray-300">Global Attendee Distribution</p>
          </div>

          {/* Milestone Celebration */}
          {milestone && (
            <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
              <div className="animate-bounce bg-gradient-to-r from-purple-600 via-pink-600 to-red-600 text-white text-4xl font-bold px-12 py-8 rounded-3xl shadow-2xl border-4 border-yellow-400">
                <div className="flex items-center gap-4">
                  <Sparkles className="w-12 h-12 animate-spin" />
                  {milestone.message}
                  <Sparkles className="w-12 h-12 animate-spin" />
                </div>
              </div>
            </div>
          )}

          {/* Live Progress Panel */}
          {isLiveFetching && liveProgress && (
            <div className="mb-6 bg-gradient-to-r from-purple-900/40 to-blue-900/40 border-2 border-purple-500/50 rounded-xl p-6">
              <h3 className="text-purple-300 font-bold text-2xl mb-4 flex items-center gap-3">
                <Zap className="w-7 h-7 text-yellow-400 animate-pulse" />
                Live Data Collection
              </h3>
              
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-black/30 rounded-lg p-4">
                  <p className="text-sm text-gray-400">Current Page</p>
                  <p className="text-3xl font-bold text-white">{liveProgress.page}</p>
                </div>
                <div className="bg-black/30 rounded-lg p-4">
                  <p className="text-sm text-gray-400">This Page</p>
                  <p className="text-3xl font-bold text-green-400">+{liveProgress.pageCount}</p>
                </div>
              </div>

              {liveProgress.newCountries.length > 0 && (
                <div className="mb-4 p-4 bg-emerald-900/30 border-2 border-emerald-500/50 rounded-lg">
                  <p className="text-emerald-300 font-semibold mb-2">🆕 New Countries Discovered:</p>
                  <div className="flex flex-wrap gap-2">
                    {liveProgress.newCountries.map((country, i) => (
                      <span key={i} className="px-3 py-1 bg-emerald-600 text-white rounded-full text-sm font-semibold animate-pulse">
                        {country}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {statusMessage && (
                <div className="p-3 bg-blue-900/30 border border-blue-500/30 rounded-lg">
                  <p className="text-blue-200 text-sm font-mono">{statusMessage}</p>
                </div>
              )}

              {liveProgress.latestAttendees.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-sm text-gray-400">Latest Attendees:</p>
                  {liveProgress.latestAttendees.map((att, i) => (
                    <div key={i} className="p-2 bg-black/20 rounded text-sm">
                      <span className="text-white font-semibold">{att.name}</span>
                      <span className="text-gray-400"> from </span>
                      <span className="text-blue-400">{att.country}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons & Info */}
          <div className="mb-6 space-y-4">
            {/* Last Fetch Time */}
            {lastFetchTime && (
              <div className="text-center p-3 bg-blue-900/20 border border-blue-500/30 rounded-lg">
                <p className="text-sm text-gray-400">Last data fetch:</p>
                <p className="text-lg font-semibold text-blue-300">{lastFetchTime.toLocaleString()}</p>
              </div>
            )}

            {/* Start Fetch or Action Buttons */}
            {!isLiveFetching && countryStats.length === 0 ? (
              <div className="text-center">
                <RainbowButton 
                  onClick={startLiveFetch}
                  className="text-xl py-6 px-12"
                >
                  <div className="flex items-center gap-3">
                    <Zap className="w-6 h-6" />
                    Start Live Data Collection
                    <Sparkles className="w-6 h-6" />
                  </div>
                </RainbowButton>
                <p className="text-gray-400 mt-4">Click to start fetching real attendee data from WebSummit!</p>
                <div className="mt-4 p-4 bg-yellow-900/20 border border-yellow-500/30 rounded-lg max-w-2xl mx-auto">
                  <p className="text-yellow-300 text-sm">
                    ⚠️ <strong>Note:</strong> The discovery API shows attendees you can connect with (typically ~100-200 people from 20-40 countries).
                    This is not the full event attendee list, but a sample for networking purposes.
                  </p>
                </div>
                
                {/* Import CSV Option */}
                <div className="mt-6">
                  <label htmlFor="csv-import" className="cursor-pointer">
                    <div className="inline-flex items-center gap-2 px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors">
                      <Upload className="w-5 h-5" />
                      Or Import CSV
                    </div>
                    <input
                      id="csv-import"
                      type="file"
                      accept=".csv"
                      onChange={importFromCSV}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3 justify-center">
                {!isLiveFetching && (
                  <>
                    <button
                      onClick={exportToCSV}
                      className="flex items-center gap-2 px-6 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold transition-colors"
                    >
                      <Download className="w-5 h-5" />
                      Export CSV
                    </button>
                    
                    <label htmlFor="csv-import-2" className="cursor-pointer">
                      <div className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors">
                        <Upload className="w-5 h-5" />
                        Import CSV
                      </div>
                      <input
                        id="csv-import-2"
                        type="file"
                        accept=".csv"
                        onChange={importFromCSV}
                        className="hidden"
                      />
                    </label>
                    
                    <button
                      onClick={startLiveFetch}
                      className="flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold transition-colors"
                    >
                      <RefreshCw className="w-5 h-5" />
                      Refresh Data
                    </button>
                    
                    <button
                      onClick={clearCache}
                      className="flex items-center gap-2 px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold transition-colors"
                    >
                      Clear Cache
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Debug Panel */}
          <div className="mb-6 bg-slate-950/80 border-2 border-cyan-500/50 rounded-xl p-4 max-h-48 overflow-y-auto">
            <h3 className="text-cyan-400 font-bold mb-2 flex items-center gap-2">
              <span className="animate-pulse">🔍</span> API Debug Log
            </h3>
            <div className="space-y-1 font-mono text-xs">
              {debugLog.length === 0 ? (
                <p className="text-gray-500">Waiting for API call...</p>
              ) : (
                debugLog.map((log, i) => (
                  <div key={i} className={`${
                    log.includes('❌') ? 'text-red-400' : 
                    log.includes('✅') ? 'text-green-400' : 
                    log.includes('⚠️') ? 'text-yellow-400' : 
                    'text-cyan-300'
                  }`}>
                    {log}
                  </div>
                ))
              )}
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="w-16 h-16 text-blue-400 animate-spin mb-4" />
              <p className="text-gray-300 text-lg">Loading attendee data...</p>
              <p className="text-gray-500 text-sm mt-2">Check debug log above...</p>
            </div>
          ) : countryStats.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <p className="text-red-400 text-xl font-bold mb-2">❌ No Data Loaded</p>
              <p className="text-gray-400">Check the debug log above for errors</p>
            </div>
          ) : (
            <>
              {/* Stats Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 mb-8">
                <div className="bg-gradient-to-br from-blue-600/30 to-blue-800/30 border-2 border-blue-500/50 rounded-2xl p-6 lg:p-8 hover:scale-105 transition-transform duration-300 shadow-xl shadow-blue-900/20">
                  <div className="flex items-center gap-3 mb-3">
                    <Users className="w-8 h-8 text-blue-300" />
                    <h3 className="text-xs lg:text-sm font-semibold text-blue-200 uppercase tracking-wider">Total Attendees</h3>
                  </div>
                  <p className="text-5xl lg:text-6xl font-extrabold text-white bg-gradient-to-r from-blue-300 to-blue-100 bg-clip-text text-transparent">{totalAttendees.toLocaleString()}</p>
                </div>

                <div className="bg-gradient-to-br from-emerald-600/30 to-emerald-800/30 border-2 border-emerald-500/50 rounded-2xl p-6 lg:p-8 hover:scale-105 transition-transform duration-300 shadow-xl shadow-emerald-900/20">
                  <div className="flex items-center gap-3 mb-3">
                    <MapPin className="w-8 h-8 text-emerald-300" />
                    <h3 className="text-xs lg:text-sm font-semibold text-emerald-200 uppercase tracking-wider">Countries</h3>
                  </div>
                  <p className="text-5xl lg:text-6xl font-extrabold text-white bg-gradient-to-r from-emerald-300 to-emerald-100 bg-clip-text text-transparent">{countryStats.length}</p>
                </div>

                <div className="bg-gradient-to-br from-orange-600/30 to-red-700/30 border-2 border-orange-500/50 rounded-2xl p-6 lg:p-8 hover:scale-105 transition-transform duration-300 shadow-xl shadow-orange-900/20">
                  <div className="flex items-center gap-3 mb-3">
                    <TrendingUp className="w-8 h-8 text-orange-300" />
                    <h3 className="text-xs lg:text-sm font-semibold text-orange-200 uppercase tracking-wider">Top Country</h3>
                  </div>
                  <p className="text-3xl lg:text-4xl font-extrabold text-white bg-gradient-to-r from-orange-300 to-orange-100 bg-clip-text text-transparent">{topCountry?.country || 'N/A'}</p>
                  <p className="text-base lg:text-lg text-orange-200 mt-1">{topCountry?.count.toLocaleString() || '0'} attendees</p>
                </div>
              </div>

              {/* Country List */}
              <div className="bg-slate-800/40 backdrop-blur-sm rounded-2xl border-2 border-slate-600/50 p-6 lg:p-8 mb-6 shadow-xl">
                <h2 className="text-2xl lg:text-3xl font-bold text-white mb-6 flex items-center gap-3">
                  <Globe className="w-7 h-7 lg:w-8 lg:h-8 text-blue-400" />
                  Attendees by Country
                </h2>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4 max-h-[600px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
                  {displayedStats.map((stat, index) => {
                    const percentage = totalAttendees > 0 ? ((stat.count / totalAttendees) * 100).toFixed(1) : '0'
                    const isTop3 = index < 3
                    
                    return (
                      <div 
                        key={stat.country} 
                        className={`flex items-center justify-between p-4 lg:p-5 rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-lg ${
                          isTop3 
                            ? 'bg-gradient-to-r from-amber-500/30 via-yellow-500/30 to-amber-600/30 border-2 border-amber-400/70 shadow-amber-900/30' 
                            : 'bg-slate-700/40 border-2 border-slate-600/40 hover:border-slate-500/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 lg:gap-4">
                          <span className={`text-base lg:text-lg font-bold min-w-[2.5rem] text-center ${
                            isTop3 ? 'text-amber-300' : 'text-slate-400'
                          }`}>
                            #{index + 1}
                          </span>
                          <div>
                            <p className={`font-bold text-sm lg:text-base ${
                              isTop3 ? 'text-amber-100' : 'text-white'
                            }`}>{stat.country}</p>
                            <p className="text-xs lg:text-sm text-slate-400">{percentage}% of total</p>
                          </div>
                        </div>
                        <span className={`text-xl lg:text-2xl font-bold ${
                          isTop3 ? 'text-amber-300' : 'text-blue-400'
                        }`}>{stat.count.toLocaleString()}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Show More Button */}
              {countryStats.length > 20 && (
                <div className="flex justify-center">
                  <RainbowButton 
                    onClick={() => setShowAll(!showAll)}
                    className="text-lg"
                  >
                    {showAll ? 'Show Less' : `Show All ${countryStats.length} Countries`}
                  </RainbowButton>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="mt-8 text-center text-gray-400">
          <p className="text-sm">Data from WebSummit Lisbon 2024 Attendee Portal</p>
        </div>
      </div>
    </div>
  )
}

export default App
