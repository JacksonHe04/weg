import { Cloud, CloudLightning, CloudRain, CloudSun, Snowflake, Sparkles, Sun, Sunset } from 'lucide-react'
import { withSky, withWeather, type PickerProps } from './model'

const skies = [
  { id: 'none', label: '常态天空', icon: CloudSun },
  { id: 'dramatic-sunset', label: '奶油晚霞', icon: Sunset },
  { id: 'clear-milkyway', label: '璀璨银河', icon: Sparkles },
] as const

const forecasts = [
  { id: 'sunny', label: '晴朗', icon: Sun },
  { id: 'partly-cloudy', label: '多云', icon: CloudSun },
  { id: 'overcast', label: '阴天', icon: Cloud },
  { id: 'rain', label: '小雨', icon: CloudRain },
  { id: 'storm', label: '暴雨', icon: CloudLightning },
  { id: 'snow', label: '大雪', icon: Snowflake },
] as const

export function WeatherPicker({ display, getControls, refresh, notice }: PickerProps) {
  if (!display.weatherId) return null
  return (
    <>
      <section className="sd-sec">
        <div className="sd-sec-head"><span>天空</span></div>
        <div className="sd-pill-grid" data-el="sky-grid">
          {skies.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className="sd-pill sd-sky-pill" data-rare={id}
              title={label} aria-label={label} aria-pressed={display.rare === id}
              onClick={() => {
                const weather = getControls()?.weather
                if (!weather) return
                const next = withSky(weather.getWeather()?.id ?? 'partly-cloudy', id)
                weather.setWeather(next, { rare: id, immediate: true })
                refresh()
                notice('天空 · ' + label)
              }}>
              <span className="sd-pill-icon"><Icon size={13} strokeWidth={1.9} aria-hidden /></span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="sd-sec">
        <div className="sd-sec-head">
          <span>天气</span>
          <span className="sd-sec-meta" data-el="weather-label">{display.weatherLabel}</span>
        </div>
        <div className="sd-icon-grid-6" data-el="weather-grid">
          {forecasts.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className="sd-icon-tile" data-weather={id}
              title={label} aria-label={label} aria-pressed={display.weatherId === id}
              onClick={() => {
                const weather = getControls()?.weather
                if (!weather) return
                const rare = withWeather(id, weather.getWeather()?.rare ?? 'none')
                weather.setWeather(id, { rare, immediate: true })
                refresh()
                notice('天气 · ' + label)
              }}>
              <Icon size={15} strokeWidth={1.9} aria-hidden />
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
