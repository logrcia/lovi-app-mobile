import * as Location from 'expo-location';
import { Platform } from 'react-native';

/**
 * Where a business is, for the ABM form. Two ways, both working on phones and on the web:
 *
 * 1. The device's current position (expo-location; the browser's geolocation API on web), for
 *    an owner standing at the business.
 * 2. An address search against OpenStreetMap's public Nominatim service, run only when the
 *    owner taps "Buscar", never while typing: its usage policy forbids autocomplete and allows
 *    at most one request per second. Expo's own geocoder is not available on web.
 */

export interface PickedLocation {
  latitude: number;
  longitude: number;
  /** Radius in metres the device reports for the fix; `null` for an address search. */
  accuracyMeters: number | null;
}

export interface AddressMatch extends PickedLocation {
  /** The full address as OpenStreetMap writes it, to confirm it is the right place. */
  label: string;
}

const FIX_TIMEOUT_MS = 15_000;
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
/** Nominatim asks every client to identify itself. Browsers send their own Referer instead. */
const NATIVE_HEADERS: Record<string, string> = { 'User-Agent': 'Lovi/1.0 (app de mascotas)' };

/** Six decimals is ~10 cm: more than enough, and keeps the stored numbers readable. */
const round6 = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

export async function getDeviceLocation(): Promise<PickedLocation> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      Platform.OS === 'web'
        ? 'El navegador no dio permiso de ubicación. Habilitalo desde el candado de la barra de direcciones.'
        : 'Necesitamos permiso de ubicación. Podés darlo desde los ajustes del teléfono.'
    );
  }

  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
  ]);

  if (!fix) {
    throw new Error('No llegó la ubicación a tiempo. Probá de nuevo o buscá la dirección.');
  }

  return {
    latitude: round6(fix.coords.latitude),
    longitude: round6(fix.coords.longitude),
    accuracyMeters: fix.coords.accuracy != null ? Math.round(fix.coords.accuracy) : null,
  };
}

let lastRequestAt = 0;
const cache = new Map<string, AddressMatch[]>();

async function nominatim<T>(path: string): Promise<T> {
  // One request per second, as the usage policy asks.
  const wait = lastRequestAt + 1_000 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();

  let response: Response;
  try {
    response = await fetch(`${NOMINATIM_URL}${path}`, {
      headers: Platform.OS === 'web' ? undefined : NATIVE_HEADERS,
    });
  } catch {
    throw new Error('No pudimos conectarnos al buscador de direcciones. Revisá tu conexión.');
  }

  if (!response.ok) {
    throw new Error('El buscador de direcciones no respondió. Probá en un rato.');
  }
  return (await response.json()) as T;
}

interface NominatimPlace {
  lat: string;
  lon: string;
  display_name: string;
}

/** Up to five matches in Argentina, best first. Repeated searches come from memory. */
export async function searchAddress(query: string): Promise<AddressMatch[]> {
  const trimmed = query.trim();
  if (trimmed.length < 4) {
    throw new Error('Escribí la dirección con calle, número y ciudad.');
  }

  const key = trimmed.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;

  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    limit: '5',
    countrycodes: 'ar',
    'accept-language': 'es',
  });
  const places = await nominatim<NominatimPlace[]>(`/search?${params.toString()}`);

  const matches = places.map((place) => ({
    latitude: round6(Number(place.lat)),
    longitude: round6(Number(place.lon)),
    accuracyMeters: null,
    label: place.display_name,
  }));
  cache.set(key, matches);
  return matches;
}

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  house_number?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  village?: string;
  state?: string;
}

/** "Avenida Corrientes 1000, San Nicolás, Buenos Aires": street, area and city, nothing more. */
function shortAddress(address: NominatimAddress | undefined): string | null {
  if (!address) return null;
  const street = [address.road ?? address.pedestrian, address.house_number]
    .filter(Boolean)
    .join(' ');
  const area = address.suburb ?? address.neighbourhood;
  const city = address.city ?? address.town ?? address.village ?? address.state;
  const parts = [street, area, city].filter((part): part is string => Boolean(part));
  const unique = parts.filter((part, index) => parts.indexOf(part) === index);
  return unique.length > 0 ? unique.join(', ').slice(0, 200) : null;
}

/**
 * The address OpenStreetMap has for a point, to prefill the field after using the device.
 * `null` when it has none or the lookup fails: the owner then types it.
 */
export async function addressFor(location: PickedLocation): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      lat: String(location.latitude),
      lon: String(location.longitude),
      format: 'jsonv2',
      addressdetails: '1',
      'accept-language': 'es',
    });
    const place = await nominatim<{ address?: NominatimAddress }>(`/reverse?${params.toString()}`);
    return shortAddress(place.address);
  } catch {
    return null;
  }
}

/** Opens the exact point so the owner can check the pin before saving. */
export function osmPointUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=18/${latitude}/${longitude}`;
}
