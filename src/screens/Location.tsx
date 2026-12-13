
import {
  faHome,
  faNewspaper,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { File } from "expo-file-system";
import * as ExpoLocation from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  collection,
  doc,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import { JSX, useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ProfileNavButton } from "../components/ProfileNavButton";
import {
  createReport,
  getApiErrorMessage,
  type CreateReportInput,
  type WasteType,
} from "../services/api";
import { auth, db, storage } from "../services/firebase";
import LocationMap from "./LocationMap";
import type {
  LocationCoordinate,
  LocationMapHandle,
} from "./LocationMap.types";

type Coordinates = {
  latitude: number;
  longitude: number;
};

export default function LocationScreen(): JSX.Element {
  const router = useRouter();

  // Receive photos and video from ReportDumping.tsx.
  const params = useLocalSearchParams<{
    photoUri?: string | string[];
    photoUris?: string | string[];
    videoUri?: string | string[];
    videoExtension?: string | string[];
  }>();

  // Support both the newer multiple-photo parameter and the older
  // single-photo parameter.
  const capturedPhotoUris: string[] = (() => {
    const rawPhotos = Array.isArray(params.photoUris)
      ? params.photoUris[0]
      : params.photoUris;

    if (rawPhotos) {
      try {
        const parsed: unknown = JSON.parse(rawPhotos);

        if (Array.isArray(parsed)) {
          return [
            ...new Set(
              parsed.filter(
                (uri): uri is string =>
                  typeof uri === "string" && uri.length > 0,
              ),
            ),
          ];
        }
      } catch {
        // Fall back to the single-photo parameter.
      }
    }

    const oldPhoto = Array.isArray(params.photoUri)
      ? params.photoUri[0]
      : params.photoUri;

    return oldPhoto ? [oldPhoto] : [];
  })();

  const capturedVideoUri = Array.isArray(params.videoUri)
    ? params.videoUri[0]
    : params.videoUri;

  const capturedVideoExtension = Array.isArray(params.videoExtension)
    ? params.videoExtension[0]
    : params.videoExtension;

   const videoFormat: "mp4" | "webm" =
   capturedVideoExtension === "webm" ? "webm" : "mp4";

  const mapRef = useRef<LocationMapHandle | null>(null);
  const hasManuallySelectedLocation = useRef(false);
  const hasEditedSiteName = useRef(false);

  const [wasteType, setWasteType] =
    useState<WasteType>("Illegal Dumping");
  const [siteName, setSiteName] = useState("");
  const [description, setDescription] = useState("");
  const [coordinates, setCoordinates] =
    useState<Coordinates | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [hasLocationPermission, setHasLocationPermission] =
    useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Get the device's current location.
  const getCurrentLocation = useCallback(async () => {
    setIsGettingLocation(true);
    setLocationError(null);
    hasManuallySelectedLocation.current = false;

    try {
      const permission =
        await ExpoLocation.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        setHasLocationPermission(false);
        throw new Error(
          "Location permission is required to submit a report.",
        );
      }

      setHasLocationPermission(true);

      const position = await ExpoLocation.getCurrentPositionAsync({
        accuracy: ExpoLocation.Accuracy.Balanced,
      });

      if (!hasManuallySelectedLocation.current) {
        const nextCoordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };

        setCoordinates(nextCoordinates);

        mapRef.current?.moveToCoordinate(
          nextCoordinates.latitude,
          nextCoordinates.longitude,
        );
      }
    } catch (error) {
      if (!hasManuallySelectedLocation.current) {
        setCoordinates(null);
      }
      setLocationError(
        error instanceof Error
          ? error.message
          : "Could not retrieve your current location.",
      );
    } finally {
      setIsGettingLocation(false);
    }
  }, []);

  // Get GPS location when the screen opens.
  useEffect(() => {
    void getCurrentLocation();
  }, [getCurrentLocation]);

  // Suggest a site name using the selected map location.
  // Do not overwrite a name entered manually by the user.
  useEffect(() => {
    if (!coordinates || hasEditedSiteName.current) return;

    let isActive = true;

    const timer = setTimeout(() => {
      ExpoLocation.reverseGeocodeAsync(coordinates)
        .then(([place]) => {
          if (!isActive || hasEditedSiteName.current || !place) return;

          const suggestion =
            place.street ??
            place.name ??
            place.district ??
            place.city ??
            "";

          setSiteName(suggestion.slice(0, 100));
        })
        .catch((error) => {
          console.warn("Could not suggest a site name.", error);
        });
    }, 600);

    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [coordinates]);

  // Handle a location selected manually on the map.
  const selectMapLocation = (coordinate: LocationCoordinate) => {
    hasManuallySelectedLocation.current = true;
    setCoordinates(coordinate);
    setLocationError(null);
  };

  // Upload one photo or video to its report-specific Storage path.
 // Upload one photo or video to its report-specific Storage path.
const uploadReportMedia = async (
  uri: string,
  reportId: string,
  mediaType: "image" | "video",
  index: number,
  extension: "mp4" | "webm" = "mp4",
) => {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to upload a report.");
  }

  let mediaBytes: Uint8Array;

  if (Platform.OS === "web") {
    const response = await fetch(uri);

    if (!response.ok) {
      throw new Error("Could not read the selected media file.");
    }

    const blob = await response.blob();
    mediaBytes = new Uint8Array(await blob.arrayBuffer());
  } else {
    const file = new File(uri);
    mediaBytes = new Uint8Array(await file.arrayBuffer());
  }

  if (mediaBytes.length === 0) {
    throw new Error("The captured media file is empty.");
  }

  const contentType =
    mediaType === "image"
      ? "image/jpeg"
      : extension === "webm"
        ? "video/webm"
        : "video/mp4";

  const filePath =
    mediaType === "image"
      ? `reports/${user.uid}/${reportId}/image-${index}.jpg`
      : `reports/${user.uid}/${reportId}/video.${extension}`;

  const fileReference = storageRef(storage, filePath);

  await uploadBytes(fileReference, mediaBytes, {
    contentType,
  });

  return fileReference;
};
  // Submit the report.
  const submitReport = async () => {
    const reportDescription = description.trim();

    if (!reportDescription) {
      Alert.alert(
        "Description required",
        "Please describe the dumping site.",
      );
      return;
    }

    if (
      capturedPhotoUris.length === 0 &&
      !capturedVideoUri
    ) {
      Alert.alert(
        "Media required",
        "Please capture at least one photo or record a video of the dumping site.",
      );
      return;
    }

    if (!auth.currentUser) {
      Alert.alert(
        "Sign in required",
        "Please sign in before submitting your report.",
      );
      return;
    }

    if (isSubmitting) return;

    if (!coordinates) {
      Alert.alert(
        "Location required",
        "Please retrieve your GPS location or select the dumping site on the map.",
      );

      if (!isGettingLocation) {
        void getCurrentLocation();
      }

      return;
    }

    setIsSubmitting(true);

    // Keep track of uploaded files so they can be deleted if submission fails.
    const uploadedFiles: ReturnType<typeof storageRef>[] = [];

    try {
      // Generate one report ID for all its uploaded media.
      const reportId = doc(collection(db, "reports")).id;

    // Upload all photos to Firebase Storage.
const imageReferences = await Promise.all(
  capturedPhotoUris.map((uri, index) =>
    uploadReportMedia(uri, reportId, "image", index),
  ),
);

uploadedFiles.push(...imageReferences);

// Get the download URLs for the uploaded images.
const imageUrls = await Promise.all(
  imageReferences.map((reference) => getDownloadURL(reference)),
);

      // Upload the video if one was recorded.
      if (capturedVideoUri) {
        const videoReference = await uploadReportMedia(
          capturedVideoUri,
          reportId,
          "video",
          0,
          videoFormat,
        );

        uploadedFiles.push(videoReference);
      }

      // Send the report information to the backend.
      // The backend uses reportId, imageCount and hasVideo to verify
      // the uploaded files in Firebase Storage.
    const reportInput = {
  reportId,
  description: reportDescription,
  wasteType,
  latitude: coordinates.latitude,
  longitude: coordinates.longitude,
  siteName: siteName.trim(),
  imageCount: capturedPhotoUris.length,
  imageUrls,
  hasVideo: Boolean(capturedVideoUri),
  videoExtension: videoFormat,
} as CreateReportInput;

      const report = await createReport(reportInput);

      Alert.alert(
        "Site reported",
        "Your site has been listed on Sites, and a cleanup campaign has been opened for pledges.",
        [
          {
            text: "See sites",
            onPress: () => router.replace("/sites"),
          },
          {
            text: "View campaign",
            onPress: () => {
              if (report.campaignId) {
                router.replace({
                  pathname: "/previewcampaign",
                  params: {
                    campaignId: report.campaignId,
                  },
                });
              } else {
                router.replace("/home");
              }
            },
          },
        ],
      );
    } catch (error) {
      console.error("Error submitting report:", error);

      // Remove uploaded files if the backend did not accept the report.
      await Promise.all(
        uploadedFiles.map(async (fileReference) => {
          try {
            await deleteObject(fileReference);
          } catch (cleanupError) {
            console.warn(
              "Could not remove an uploaded report file:",
              cleanupError,
            );
          }
        }),
      );

      Alert.alert(
        "Report not submitted",
        getApiErrorMessage(
          error,
          "Something went wrong while submitting your report. Please try again.",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* HEADER */}
          <View style={styles.header}>
            <Pressable onPress={() => router.back()}>
              <Text style={styles.backIcon}>‹</Text>
            </Pressable>

            <View style={styles.logoMark}>
              <Image
                source={require("../../assets/images/cleanmystreet.png")}
                style={styles.logo}
              />
            </View>

            <Text style={styles.brandName}>
              Report a Dumping Site
            </Text>
          </View>

          {/* LOCATION MAP */}
          <Text style={styles.sectionTitle}>Location (GPS)</Text>

          <View style={styles.mapBox}>
            <LocationMap
              ref={mapRef}
              coordinates={coordinates}
              fallbackText={
                coordinates
                  ? `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}`
                  : locationError ??
                    "Use your device location to set the report location."
              }
              hasLocationPermission={hasLocationPermission}
              onSelectLocation={selectMapLocation}
            />

            <View
              pointerEvents="none"
              style={styles.mapInstruction}
            >
              <Text style={styles.mapInstructionText}>
                {coordinates
                  ? "Tap the map or drag the pin to adjust the location"
                  : isGettingLocation
                    ? "Finding your location..."
                    : "Tap the map to select the dumping site"}
              </Text>
            </View>

            <View style={styles.coordinatesCard}>
              <Text style={styles.mapText}>
                {coordinates
                  ? "Report location"
                  : isGettingLocation
                    ? "Getting location..."
                    : "Location needed"}
              </Text>

              <Text style={styles.mapSubText}>
                {coordinates
                  ? `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}`
                  : locationError ?? "Your GPS location is required."}
              </Text>
            </View>

            <Pressable
              style={styles.locationButton}
              onPress={() => void getCurrentLocation()}
              disabled={isGettingLocation}
              accessibilityRole="button"
            >
              <Text style={styles.locationButtonText}>
                {isGettingLocation
                  ? "Getting location..."
                  : coordinates
                    ? "Refresh GPS location"
                    : "Get my location"}
              </Text>
            </Pressable>
          </View>

          {/* SITE NAME */}
          <Text style={styles.sectionTitle}>Site name</Text>

          <TextInput
            value={siteName}
            onChangeText={(text) => {
              hasEditedSiteName.current = true;
              setSiteName(text);
            }}
            style={styles.siteNameInput}
            placeholder="Street or landmark, e.g. Musgrave Road"
            placeholderTextColor="#7A817C"
            maxLength={100}
            accessibilityLabel="Site name"
          />

          <Text style={styles.fieldHint}>
            Shown on the Sites list. Suggested from the map location.
          </Text>

          {/* DESCRIPTION */}
          <Text style={styles.sectionTitle}>Description</Text>

          <TextInput
            value={description}
            onChangeText={setDescription}
            style={styles.descriptionBox}
            placeholder="Describe the size of the dumping site, type of waste and any hazards"
            placeholderTextColor="#7A817C"
            multiline
            textAlignVertical="top"
          />

          {/* WASTE TYPE */}
          <Text style={styles.sectionTitle}>Waste Type</Text>

          <View style={styles.wasteTypeContainer}>
            <Pressable
              style={[
                styles.wasteOption,
                wasteType === "Household" && styles.selectedWaste,
              ]}
              onPress={() => setWasteType("Household")}
            >
              <Text
                style={[
                  styles.wasteText,
                  wasteType === "Household" &&
                    styles.selectedWasteText,
                ]}
              >
                Household
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.wasteOption,
                wasteType === "Construction" &&
                  styles.selectedWaste,
              ]}
              onPress={() => setWasteType("Construction")}
            >
              <Text
                style={[
                  styles.wasteText,
                  wasteType === "Construction" &&
                    styles.selectedWasteText,
                ]}
              >
                Construction
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.wasteOption,
                wasteType === "Illegal Dumping" &&
                  styles.selectedWaste,
              ]}
              onPress={() => setWasteType("Illegal Dumping")}
            >
              <Text
                style={[
                  styles.wasteText,
                  wasteType === "Illegal Dumping" &&
                    styles.selectedWasteText,
                ]}
              >
                Illegal Dumping
              </Text>
            </Pressable>
          </View>

          {/* MEDIA SUMMARY */}
          <View style={styles.mediaSummary}>
            <Text style={styles.mediaSummaryTitle}>
              Attached Media
            </Text>

            <Text style={styles.mediaSummaryText}>
              Photos: {capturedPhotoUris.length}/10
            </Text>

            <Text style={styles.mediaSummaryText}>
              Video: {capturedVideoUri ? "1 recorded" : "Not recorded"}
            </Text>
          </View>

          {/* SUBMIT BUTTON */}
          <Pressable
            style={[
              styles.submitButton,
              isSubmitting && styles.disabledButton,
            ]}
            onPress={submitReport}
            disabled={isSubmitting}
            accessibilityRole="button"
          >
            <Text style={styles.submitButtonText}>
              {isSubmitting
                ? "Uploading media and submitting..."
                : "Submit Report"}
            </Text>
          </Pressable>

          <Text style={styles.notificationText}>
            Your site will appear on Sites, and a cleanup campaign will
            be opened on Home so neighbours can pledge.
          </Text>
        </ScrollView>

        {/* BOTTOM NAVIGATION */}
        <View style={styles.bottomNav}>
          <Pressable
            onPress={() => router.push("/home")}
            accessibilityLabel="Go to Home"
          >
            <FontAwesomeIcon
              icon={faHome}
              size={20}
              color="#124A2A"
            />
          </Pressable>

          <Pressable
            onPress={() => router.push("/news")}
            accessibilityLabel="View News"
          >
            <FontAwesomeIcon
              icon={faNewspaper}
              size={20}
              color="#124A2A"
            />
          </Pressable>

          <Pressable
            style={styles.addButton}
            onPress={() => router.push("/reportdumping")}
          >
            <Text style={styles.addButtonText}>+</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/community")}
            accessibilityLabel="View community"
          >
            <FontAwesomeIcon
              icon={faUsers}
              size={20}
              color="#124A2A"
            />
          </Pressable>

          <ProfileNavButton />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },

  screen: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },

  content: {
    padding: 16,
    paddingBottom: 100,
  },

  header: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 30,
  },

  backIcon: {
    color: "#17201A",
    fontSize: 32,
    lineHeight: 32,
    marginRight: 8,
  },

  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#1F7A3F",
    alignItems: "center",
    justifyContent: "center",
  },

  logo: {
    width: 52,
    height: 52,
    resizeMode: "contain",
  },

  brandName: {
    color: "#17201A",
    fontSize: 14,
    fontWeight: "600",
    marginLeft: 9,
  },

  sectionTitle: {
    color: "#17201A",
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 10,
    marginTop: 5,
  },

  mapBox: {
    width: "100%",
    height: 300,
    backgroundColor: "#E5E5E5",
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 24,
  },

  mapInstruction: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
    backgroundColor: "#FFFFFFE8",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },

  mapInstructionText: {
    color: "#17201A",
    fontSize: 11,
    fontWeight: "600",
  },

  coordinatesCard: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 56,
    backgroundColor: "#FFFFFFE8",
    borderRadius: 8,
    padding: 9,
  },

  mapText: {
    color: "#17201A",
    fontSize: 15,
    fontWeight: "700",
  },

  mapSubText: {
    color: "#68706A",
    fontSize: 11,
    marginTop: 4,
    textAlign: "center",
    paddingHorizontal: 12,
  },

  locationButton: {
    position: "absolute",
    right: 10,
    bottom: 10,
    backgroundColor: "#1F7A3F",
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },

  locationButtonText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },

  siteNameInput: {
    width: "100%",
    height: 46,
    backgroundColor: "#E5E5E5",
    borderRadius: 10,
    paddingHorizontal: 14,
    color: "#17201A",
    fontSize: 12,
  },

  fieldHint: {
    color: "#68706A",
    fontSize: 10,
    marginTop: 6,
    marginBottom: 20,
  },

  descriptionBox: {
    width: "100%",
    height: 170,
    backgroundColor: "#E5E5E5",
    borderRadius: 10,
    padding: 14,
    color: "#17201A",
    fontSize: 12,
    marginBottom: 24,
  },

  wasteTypeContainer: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 24,
  },

  wasteOption: {
    flex: 1,
    minHeight: 42,
    backgroundColor: "#E5E5E5",
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },

  wasteText: {
    color: "#17201A",
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
  },

  selectedWaste: {
    backgroundColor: "#1F7A3F",
  },

  selectedWasteText: {
    color: "#FFFFFF",
  },

  mediaSummary: {
    backgroundColor: "#EAF4ED",
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
  },

  mediaSummaryTitle: {
    color: "#17201A",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 7,
  },

  mediaSummaryText: {
    color: "#68706A",
    fontSize: 11,
    marginTop: 3,
  },

  submitButton: {
    width: "100%",
    minHeight: 46,
    backgroundColor: "#1F7A3F",
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
    paddingHorizontal: 10,
  },

  disabledButton: {
    opacity: 0.6,
  },

  submitButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },

  notificationText: {
    color: "#68706A",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    paddingHorizontal: 15,
    marginBottom: 10,
  },

  bottomNav: {
    minHeight: 68,
    borderTopWidth: 1,
    borderTopColor: "#E8E8E8",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 10,
  },

  addButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: "#68706A",
    alignItems: "center",
    justifyContent: "center",
  },

  addButtonText: {
    color: "#17201A",
    fontSize: 28,
    fontWeight: "300",
    lineHeight: 30,
  },
});
