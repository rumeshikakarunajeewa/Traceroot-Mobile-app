import * as Location from 'expo-location';
import { WeatherForecastItem, WeatherMetrics } from '../types/farmer.types';
import { tryParseCoordinates } from './location.service';

const OPENWEATHER_BASE_URL = 'https://api.openweathermap.org/data/2.5';

function getApiKey(): string {
  const key = process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY;
  if (!key) {
    throw new Error('Missing EXPO_PUBLIC_OPENWEATHER_API_KEY in environment');
  }
  return key;
}

function buildAdvisories(params: {
  tempC: number;
  humidityPercent: number;
  windSpeedKmh: number;
  rainMm?: number;
  forecast?: WeatherForecastItem[];
}): string[] {
  const advisories: string[] = [];
  const hasUpcomingRain =
    (params.rainMm ?? 0) > 0 ||
    (params.forecast?.some((item) => item.popPercent >= 50) ?? false);

  if (hasUpcomingRain) {
    advisories.push('Rain expected: Consider postponing irrigation.');
  } else if (params.forecast && params.forecast.length > 0) {
    advisories.push('No expected rainfall: Consider irrigation planning.');
  }

  if (params.tempC >= 33) {
    advisories.push('High temperature: Monitor crop water requirements.');
  }

  if (params.humidityPercent >= 80) {
    advisories.push('High humidity: Monitor crops for potential fungal disease conditions.');
  }

  if (params.windSpeedKmh >= 25) {
    advisories.push('Strong wind: Take precautions for vulnerable crops.');
  }

  return advisories;
}

async function fetchForecast(
  lat: number,
  lon: number,
  apiKey: string
): Promise<WeatherForecastItem[]> {
  try {
    const url = `${OPENWEATHER_BASE_URL}/forecast?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=en`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data?.list)) return [];

    return data.list.slice(0, 5).map((item: any) => ({
      dtTxt: item.dt_txt ?? '',
      tempC: Math.round(item.main?.temp ?? 0),
      condition: item.weather?.[0]?.main ?? 'Clear',
      popPercent: Math.round((item.pop ?? 0) * 100),
    }));
  } catch {
    return [];
  }
}

function mapCurrentWeatherResponse(
  data: any,
  forecast: WeatherForecastItem[],
  farmerType = 'Organic Grower'
): WeatherMetrics {
  const tempC = Math.round(data.main?.temp ?? 0);
  const humidityPercent = Math.round(data.main?.humidity ?? 0);
  const windSpeedKmh = Math.round((data.wind?.speed ?? 0) * 3.6);
  const rainMm = data.rain?.['1h'] ?? data.rain?.['3h'] ?? undefined;
  const maxPop =
    forecast.length > 0
      ? Math.max(...forecast.map((f) => f.popPercent))
      : rainMm
        ? 100
        : 0;

  return {
    location: data.name
      ? `${data.name}${data.sys?.country ? `, ${data.sys.country}` : ''}`
      : 'Current Location',
    farmerType,
    temperatureC: tempC,
    weatherCondition: data.weather?.[0]?.main ?? 'Clear',
    highTempC: Math.round(data.main?.temp_max ?? tempC),
    lowTempC: Math.round(data.main?.temp_min ?? tempC),
    humidityPercent,
    precipitationPercent: maxPop,
    windSpeedKmh,
    feelsLikeC: Math.round(data.main?.feels_like ?? tempC),
    pressureHpa: data.main?.pressure ?? undefined,
    rainMm,
    iconCode: data.weather?.[0]?.icon ?? undefined,
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    forecast,
    advisories: buildAdvisories({
      tempC,
      humidityPercent,
      windSpeedKmh,
      rainMm,
      forecast,
    }),
  };
}

export async function fetchWeatherByCoords(
  lat: number,
  lon: number,
  farmerType?: string
): Promise<WeatherMetrics> {
  const apiKey = getApiKey();
  const currentUrl = `${OPENWEATHER_BASE_URL}/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=en`;
  const res = await fetch(currentUrl);
  if (!res.ok) {
    throw new Error(`OpenWeatherMap error: ${res.status}`);
  }
  const data = await res.json();
  const forecast = await fetchForecast(lat, lon, apiKey);
  return mapCurrentWeatherResponse(data, forecast, farmerType);
}

export async function fetchWeatherByCity(
  city: string,
  farmerType?: string
): Promise<WeatherMetrics> {
  const apiKey = getApiKey();
  const currentUrl = `${OPENWEATHER_BASE_URL}/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric&lang=en`;
  const res = await fetch(currentUrl);
  if (!res.ok) {
    throw new Error(`OpenWeatherMap city lookup failed: ${res.status}`);
  }
  const data = await res.json();
  const lat = data.coord?.lat;
  const lon = data.coord?.lon;
  const forecast =
    typeof lat === 'number' && typeof lon === 'number'
      ? await fetchForecast(lat, lon, apiKey)
      : [];
  return mapCurrentWeatherResponse(data, forecast, farmerType);
}

export async function getFarmerLocationAndWeather(farmerType?: string): Promise<{
  weather: WeatherMetrics | null;
  permissionDenied: boolean;
}> {
  const currentPermission = await Location.getForegroundPermissionsAsync();
  const { status } =
    currentPermission.status === 'undetermined'
      ? await Location.requestForegroundPermissionsAsync()
      : currentPermission;
  if (status !== 'granted') {
    return { weather: null, permissionDenied: true };
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  const weather = await fetchWeatherByCoords(
    position.coords.latitude,
    position.coords.longitude,
    farmerType
  );
  return { weather, permissionDenied: false };
}

// ---------------------------------------------------------------------------
// Farmer-profile weather (Open-Meteo: free, no API key required)
// ---------------------------------------------------------------------------

const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

export interface FarmerWeatherLocation {
  farmerType?: string;
  latitude?: number;
  longitude?: number;
  coordinates?: string;
  location?: string;
  district?: string;
  province?: string;
  country?: string;
}

export type FarmerWeatherResult =
  | { status: 'ok'; weather: WeatherMetrics }
  | { status: 'no-location'; weather?: undefined };

/** Same text the farmer profile shows next to its location pin. */
export function getFarmerProfileLocationLabel(profile: FarmerWeatherLocation): string {
  return (
    profile.location?.trim() ||
    [profile.district, profile.province].map((s) => s?.trim()).filter(Boolean).join(', ') ||
    profile.country?.trim() ||
    ''
  );
}

function weatherCodeToCondition(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Clear';
}

async function geocodePlaceName(
  name: string,
  countryCode?: string
): Promise<{ latitude: number; longitude: number } | null> {
  const params = `name=${encodeURIComponent(name)}&count=1&language=en&format=json${
    countryCode ? `&countryCode=${countryCode}` : ''
  }`;
  const res = await fetch(`${OPEN_METEO_GEOCODING_URL}?${params}`);
  if (!res.ok) throw new Error(`Geocoding failed: ${res.status}`);
  const data = await res.json();
  const hit = data?.results?.[0];
  return typeof hit?.latitude === 'number' && typeof hit?.longitude === 'number'
    ? { latitude: hit.latitude, longitude: hit.longitude }
    : null;
}

/** Turns the profile's saved location into coordinates, or null if the profile has none. */
async function resolveProfileCoordinates(
  profile: FarmerWeatherLocation
): Promise<{ latitude: number; longitude: number } | null> {
  if (
    typeof profile.latitude === 'number' &&
    typeof profile.longitude === 'number' &&
    Number.isFinite(profile.latitude) &&
    Number.isFinite(profile.longitude)
  ) {
    return { latitude: profile.latitude, longitude: profile.longitude };
  }

  // Saved coordinates string, or a known Sri Lankan district
  const local =
    tryParseCoordinates(profile.coordinates, profile.district) ??
    tryParseCoordinates(null, profile.location);
  if (local) return local;

  // Any other place name: geocode it (strip address parts to the first segment)
  const names = [profile.district, profile.location, profile.province]
    .map((n) => n?.split(',')[0]?.trim())
    .filter((n): n is string => !!n);
  if (names.length === 0) return null;

  const countryCode = /sri\s*lanka/i.test(profile.country ?? '') ? 'LK' : undefined;
  for (const name of names) {
    const hit = await geocodePlaceName(name, countryCode);
    if (hit) return hit;
  }
  throw new Error(`Could not find coordinates for "${names[0]}"`);
}

async function fetchOpenMeteoWeather(
  latitude: number,
  longitude: number
): Promise<Omit<WeatherMetrics, 'location' | 'farmerType'>> {
  const params = [
    `latitude=${latitude}`,
    `longitude=${longitude}`,
    'current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,surface_pressure',
    'hourly=temperature_2m,precipitation_probability,weather_code',
    'daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    'wind_speed_unit=kmh',
    'timezone=auto',
    'forecast_days=2',
  ].join('&');
  const res = await fetch(`${OPEN_METEO_FORECAST_URL}?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo error: ${res.status}`);
  const data = await res.json();

  const current = data?.current;
  if (!current) throw new Error('Open-Meteo returned no current weather');

  const tempC = Math.round(current.temperature_2m ?? 0);
  const humidityPercent = Math.round(current.relative_humidity_2m ?? 0);
  const windSpeedKmh = Math.round(current.wind_speed_10m ?? 0);
  const rainMm = typeof current.precipitation === 'number' && current.precipitation > 0
    ? current.precipitation
    : undefined;

  // Next 5 readings, 3 hours apart, starting from the current hour
  const times: string[] = data?.hourly?.time ?? [];
  const currentHour = typeof current.time === 'string' ? current.time.slice(0, 13) : '';
  const startIdx = Math.max(0, times.findIndex((t) => t.slice(0, 13) === currentHour));
  const forecast: WeatherForecastItem[] = [];
  for (let i = startIdx; i < times.length && forecast.length < 5; i += 3) {
    forecast.push({
      dtTxt: times[i].replace('T', ' '),
      tempC: Math.round(data.hourly.temperature_2m?.[i] ?? tempC),
      condition: weatherCodeToCondition(data.hourly.weather_code?.[i] ?? 0),
      popPercent: Math.round(data.hourly.precipitation_probability?.[i] ?? 0),
    });
  }

  const todayPop = data?.daily?.precipitation_probability_max?.[0];
  const precipitationPercent = Math.round(
    typeof todayPop === 'number'
      ? todayPop
      : forecast.length > 0
        ? Math.max(...forecast.map((f) => f.popPercent))
        : 0
  );

  return {
    temperatureC: tempC,
    weatherCondition: weatherCodeToCondition(current.weather_code ?? 0),
    highTempC: Math.round(data?.daily?.temperature_2m_max?.[0] ?? tempC),
    lowTempC: Math.round(data?.daily?.temperature_2m_min?.[0] ?? tempC),
    humidityPercent,
    precipitationPercent,
    windSpeedKmh,
    feelsLikeC: Math.round(current.apparent_temperature ?? tempC),
    pressureHpa: typeof current.surface_pressure === 'number' ? Math.round(current.surface_pressure) : undefined,
    rainMm,
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    forecast,
    advisories: buildAdvisories({ tempC, humidityPercent, windSpeedKmh, rainMm, forecast }),
  };
}

/**
 * Live weather for the farm location saved on the farmer's profile.
 * The location label is the profile's own location text, not a weather-station name.
 */
export async function getWeatherForFarmerProfile(
  profile: FarmerWeatherLocation
): Promise<FarmerWeatherResult> {
  const coords = await resolveProfileCoordinates(profile);
  if (!coords) return { status: 'no-location' };

  const metrics = await fetchOpenMeteoWeather(coords.latitude, coords.longitude);
  return {
    status: 'ok',
    weather: {
      ...metrics,
      location: getFarmerProfileLocationLabel(profile) || 'Farm location',
      farmerType: profile.farmerType ?? '',
    },
  };
}
