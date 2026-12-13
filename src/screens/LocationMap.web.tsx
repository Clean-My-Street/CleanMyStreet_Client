import "leaflet/dist/leaflet.css";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type {
  LocationMapHandle,
  LocationMapProps,
} from "./LocationMap.types";

const DEFAULT_CENTER: [number, number] = [-29.8587, 31.0218];

const LocationMap = forwardRef<LocationMapHandle, LocationMapProps>(
  function LocationMap(
    { coordinates, fallbackText, onSelectLocation },
    ref,
  ) {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const leafletRef = useRef<any>(null);
    const markerRef = useRef<any>(null);
    const [mapReady, setMapReady] = useState(false);

    useImperativeHandle(
      ref,
      () => ({
        moveToCoordinate(latitude, longitude) {
          mapRef.current?.panTo([latitude, longitude], {
            animate: true,
            duration: 0.4,
          });
        },
      }),
      [],
    );

    useEffect(() => {
      if (Platform.OS !== "web" || !mapContainerRef.current) return;

      let cancelled = false;

      async function initialiseMap() {
        const L = await import("leaflet");
        if (cancelled || !mapContainerRef.current || mapRef.current) return;

        leafletRef.current = L;
        const initialCenter = coordinates
          ? [coordinates.latitude, coordinates.longitude] as [number, number]
          : DEFAULT_CENTER;
        const map = L.map(mapContainerRef.current).setView(initialCenter, coordinates ? 17 : 13);

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        }).addTo(map);

        map.on("click", (event: any) => {
          const { lat, lng } = event.latlng;
          onSelectLocation({ latitude: lat, longitude: lng });
        });

        mapRef.current = map;
        setMapReady(true);
      }

      initialiseMap().catch((error) => {
        console.error("Could not initialise the dumping-site map:", error);
      });

      return () => {
        cancelled = true;
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
        markerRef.current = null;
        leafletRef.current = null;
        setMapReady(false);
      };
    }, []);

    useEffect(() => {
      const map = mapRef.current;
      const L = leafletRef.current;
      if (!mapReady || !map || !L) return;

      if (!coordinates) {
        if (markerRef.current) {
          markerRef.current.remove();
          markerRef.current = null;
        }
        return;
      }

      const position: [number, number] = [
        coordinates.latitude,
        coordinates.longitude,
      ];

      if (markerRef.current) {
        markerRef.current.setLatLng(position);
      } else {
        const marker = L.marker(position, {
          draggable: true,
          icon: L.divIcon({
            className: "dumping-site-marker",
            html: '<div style="width:18px;height:18px;border-radius:50%;background:#36B86B;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.35)"></div>',
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
        }).addTo(map);

        marker.on("dragend", (event: any) => {
          const position = event.target.getLatLng();
          onSelectLocation({
            latitude: position.lat,
            longitude: position.lng,
          });
        });
        markerRef.current = marker;
      }

      map.panTo(position, { animate: true, duration: 0.4 });
    }, [coordinates, mapReady, onSelectLocation]);

    return (
      <View style={styles.container}>
        <div
          ref={mapContainerRef}
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 12,
          }}
        />
        {!mapReady && (
          <View style={styles.loading}>
            <Text style={styles.loadingText}>{fallbackText}</Text>
          </View>
        )}
      </View>
    );
  },
);

export default LocationMap;

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    backgroundColor: "#E5E5E5",
  },
  loadingText: {
    color: "#68706A",
    fontSize: 11,
    textAlign: "center",
  },
});
