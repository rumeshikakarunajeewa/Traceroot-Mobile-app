import * as Location from 'expo-location';
import { WeatherForecastItem, WeatherMetrics } from '../types/farmer.types';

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
  const { status } = await Location.requestForegroundPermissionsAsync();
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
