import {
  faComments,
  faHome,
  faNewspaper,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import * as ExpoLocation from "expo-location";
import { useRouter } from "expo-router";
import { JSX, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SearchBar } from "../components/SearchBar";
import { matchesSearch } from "../utils/search";
import { ProfileNavButton } from "../components/ProfileNavButton";
import {
  isGooglePlacesConfigured,
  searchNearbyWasteFacilities,
  type NearbyWasteFacility,
} from "../services/nearbyWasteFacilitiesService";
import {
  NEWS_CATEGORIES,
  subscribeNewsArticles,
  type NewsArticle,
  type NewsCategory,
} from "../services/newsService";
import {
  subscribeRecentReportedSites,
  type ReportedSite,
} from "../services/reportService";
import { formatRelativeTime } from "../utils/formatRelativeTime";
type Filter =
  | "All"
  | "Local News"
  | "Nearby Dumping Sites"
  | "Nearby Facilities"
  | NewsCategory;

type NewsFeedItem =
  | {
    kind: "news";
    id: string;
    title: string;
    story: string;
    imageUrl: string | null;
    publishedAt: Date;
    category: NewsCategory;
    article: NewsArticle;
  }
  | {
    kind: "facility";
    id: string;
    title: string;
    story: string;
    category: string;
    facility: NearbyWasteFacility;
  }
  | {
    kind: "site";
    id: string;
    title: string;
    story: string;
    imageUrl: string | null;
    publishedAt: Date;
    category: string;
    site: ReportedSite;
    distanceKm: number | null;
  };
type DatedNewsFeedItem = Exclude<NewsFeedItem, { kind: "facility" }>;

const filters: Filter[] = [
  "All",
  "Local News",
  "Nearby Dumping Sites",
  "Nearby Facilities",
  ...NEWS_CATEGORIES,
];
const nearbyRadiusKm = 25;
const initialFacilityCount = 10;

function interleaveFacilities(
  feedItems: NewsFeedItem[],
  facilityItems: NewsFeedItem[],
): NewsFeedItem[] {
  if (!feedItems.length) return facilityItems;

  const mixedItems: NewsFeedItem[] = [];
  feedItems.forEach((item, index) => {
    mixedItems.push(item);
    const firstFacility = Math.floor(
      (index * facilityItems.length) / feedItems.length,
    );
    const nextFacility = Math.floor(
      ((index + 1) * facilityItems.length) / feedItems.length,
    );
    mixedItems.push(...facilityItems.slice(firstFacility, nextFacility));
  });
  return mixedItems;
}

export default function News(): JSX.Element {
  const router = useRouter();
  const listRef = useRef<ScrollView>(null);
  const [activeFilter, setActiveFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [sites, setSites] = useState<ReportedSite[]>([]);
  const [isArticlesLoading, setIsArticlesLoading] = useState(true);
  const [areSitesLoading, setAreSitesLoading] = useState(true);
  const [articlesError, setArticlesError] = useState<string | null>(null);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [nearbyRetryCount, setNearbyRetryCount] = useState(0);
  const [nearbyFacilities, setNearbyFacilities] = useState<
    NearbyWasteFacility[]
  >([]);
  const [isNearbyFacilitiesLoading, setIsNearbyFacilitiesLoading] =
    useState(false);
  const [nearbyFacilitiesError, setNearbyFacilitiesError] = useState<
    string | null
  >(null);
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locationMessage, setLocationMessage] = useState(
    "Getting your location...",
  );
  const [isGettingLocation, setIsGettingLocation] = useState(true);

  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(
    null,
  );
  

  useEffect(() => {
    const unsubscribeArticles = subscribeNewsArticles(
      (nextArticles) => {
        setArticles(nextArticles);
        setArticlesError(null);
        setIsArticlesLoading(false);
      },
      (error) => {
        setArticlesError(error.message);
        setIsArticlesLoading(false);
      },
    );
    const unsubscribeSites = subscribeRecentReportedSites(
      (nextSites) => {
        setSites(nextSites);
        setSitesError(null);
        setAreSitesLoading(false);
      },
      (error) => {
        setSitesError(error.message);
        setAreSitesLoading(false);
      },
    );
    return () => {
      unsubscribeArticles();
      unsubscribeSites();
    };
  }, [retryCount]);

  const getUserLocation = useCallback(async () => {
    try {
      let permission = await ExpoLocation.getForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        permission = await ExpoLocation.requestForegroundPermissionsAsync();
      }
      if (permission.status !== "granted") {
        setUserLocation(null);
        setLocationMessage(
          "Location permission was not granted. Showing reported sites without distance.",
        );
        return;
      }

      const position = await ExpoLocation.getCurrentPositionAsync({
        accuracy: ExpoLocation.Accuracy.Balanced,
      });
      setUserLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      setLocationMessage(
        `Searching within ${nearbyRadiusKm} km for reported and mapped waste sites.`,
      );
    } catch (error) {
      setUserLocation(null);
      setLocationMessage(
        error instanceof Error
          ? `Location unavailable: ${error.message} Showing reported sites without distance.`
          : "Location unavailable. Showing reported sites without distance.",
      );
    } finally {
      setIsGettingLocation(false);
    }
  }, []);

  useEffect(() => {
    // Location state updates follow asynchronous permission and GPS responses.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void getUserLocation();
  }, [getUserLocation]);

  useEffect(() => {
    if (!userLocation) {
      setNearbyFacilities([]);
      setNearbyFacilitiesError(null);
      setIsNearbyFacilitiesLoading(false);
      return;
    }

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsNearbyFacilitiesLoading(true);
    setNearbyFacilitiesError(null);
    void searchNearbyWasteFacilities(userLocation, controller.signal)
      .then(({ facilities, errors }) => {
        if (controller.signal.aborted) return;
        setNearbyFacilities(facilities);
        setNearbyFacilitiesError(errors.length ? errors.join(" ") : null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setNearbyFacilities([]);
        setNearbyFacilitiesError(
          error instanceof Error
            ? error.message
            : "Nearby waste facilities could not be loaded.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsNearbyFacilitiesLoading(false);
      });

    return () => controller.abort();
  }, [nearbyRetryCount, userLocation]);

  const retryFeeds = () => {
    setIsArticlesLoading(true);
    setAreSitesLoading(true);
    setArticlesError(null);
    setSitesError(null);
    setRetryCount((count) => count + 1);
    setNearbyRetryCount((count) => count + 1);
  };

  const retryNearbyFacilities = () => {
    setNearbyFacilitiesError(null);
    setIsNearbyFacilitiesLoading(true);
    setNearbyRetryCount((count) => count + 1);
  };

  const retryLocation = () => {
    setIsGettingLocation(true);
    setLocationMessage("Getting your location...");
    void getUserLocation();
  };

  const siteItems: DatedNewsFeedItem[] = sites
    .map((site) => {
      const distanceKm = userLocation
        ? calculateDistanceKm(
          userLocation.latitude,
          userLocation.longitude,
          site.latitude,
          site.longitude,
        )
        : null;
      return {
        kind: "site" as const,
        id: site.id,
        title: `${site.wasteType} dumping site`,
        story: site.description,
        imageUrl: site.imageUrl,
        publishedAt: site.createdAt,
        category: `Reported site · ${formatReportStatus(site.status)}`,
        site,
        distanceKm,
      };
    })
    .filter(
      (item) =>
        item.distanceKm === null || item.distanceKm <= nearbyRadiusKm,
    )
    .sort((first, second) => {
      if (first.distanceKm !== null && second.distanceKm !== null) {
        return first.distanceKm - second.distanceKm;
      }
      return second.publishedAt.getTime() - first.publishedAt.getTime();
    });

  const newsItems: DatedNewsFeedItem[] = articles.map((article) => ({
    kind: "news",
    id: article.id,
    title: article.title,
    story: article.story,
    imageUrl: article.imageUrl,
    publishedAt: article.publishedAt,
    category: article.category,
    article,
  }));

  const facilityItems: NewsFeedItem[] = nearbyFacilities.map((facility) => ({
    kind: "facility",
    id: facility.id,
    title: facility.name,
    story: facility.address ?? facility.category,
    category: facility.category,
    facility,
  }));
  const allFeedItems: DatedNewsFeedItem[] = [...newsItems, ...siteItems].sort(
    (first, second) =>
      second.publishedAt.getTime() - first.publishedAt.getTime(),
  );
  const mixedAllItems = interleaveFacilities(
    allFeedItems,
    facilityItems.slice(0, initialFacilityCount),
  );
  const filteredByCategory =
    activeFilter === "All"
      ? mixedAllItems
      : activeFilter === "Local News"
        ? newsItems
        : activeFilter === "Nearby Dumping Sites"
          ? siteItems
          : activeFilter === "Nearby Facilities"
            ? facilityItems
            : activeFilter === "Sites"
              ? [
                ...newsItems.filter((item) => item.category === "Sites"),
                ...siteItems,
              ]
              : newsItems.filter((item) => item.category === activeFilter);
  const filteredItems = filteredByCategory.filter((item) =>
    matchesSearch(search, item.title, item.story, item.category),
  );

  const showAllNews = () => {
    setActiveFilter("All");
    listRef.current?.scrollTo({ y: 0, animated: true });
  };

  const openFacilityMap = async (facility: NearbyWasteFacility) => {
    try {
      await Linking.openURL(facility.mapsUrl);
    } catch (error) {
      Alert.alert(
        "Could not open map",
        error instanceof Error
          ? error.message
          : "Please try again later.",
      );
    }
  };


  const openOriginalArticle = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert(
        "Could not open article",
        error instanceof Error
          ? error.message
          : "Please try again later.",
      );
    }
  };

  if (selectedArticle) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.screen}>
          <ScrollView
            contentContainerStyle={styles.articleContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Article Header */}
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

              <Text style={styles.brandName}>News And Sites</Text>
            </View>

            {/* Article */}
            <View style={styles.fullArticle}>
              <View style={styles.articleImageLarge}>
                {selectedArticle.imageUrl ? (
                  <Image
                    source={{ uri: selectedArticle.imageUrl }}
                    style={styles.articleImage}
                    resizeMode="cover"
                  />
                ) : null}
              </View>

              <Text style={styles.fullArticleTitle}>
                {selectedArticle.title}
              </Text>


              <Text style={styles.fullArticleTime}>
                Posted {formatRelativeTime(selectedArticle.publishedAt)}
              </Text>

              {selectedArticle.sourceName && (
                <Text style={styles.articleSource}>
                  Source: {selectedArticle.sourceName}
                </Text>
              )}

              {selectedArticle.sourceUrl && (
                <Pressable
                  onPress={() =>
                    void openOriginalArticle(selectedArticle.sourceUrl!)
                  }
                  accessibilityRole="link"
                >
                  <Text style={styles.originalArticleLink}>
                    Read original article →
                  </Text>
                </Pressable>
              )}

              <View style={styles.articleDivider} />

              <Text style={styles.storyText}>
                {selectedArticle.story}
              </Text>

            </View>
          </ScrollView>

          {/* Bottom Navigation */}
          <View style={styles.bottomNav}>
            <Pressable
              onPress={() => router.push("/home")}
              accessibilityLabel="Go to Home"
            >
              <FontAwesomeIcon icon={faHome} size={20} color="#124A2A" />
            </Pressable>

            <Pressable
              onPress={() => setSelectedArticle(null)}
              accessibilityLabel="View News"
            >
              <FontAwesomeIcon icon={faNewspaper} size={20} color="#36B86B" />
            </Pressable>

            <Pressable
              style={styles.addButton}
              onPress={() => router.push("/reportdumping")}
              accessibilityLabel="Report dumping site"
            >
              <Text style={styles.addButtonText}>+</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push("/community")}
              accessibilityLabel="Open community messages"
            >
              <FontAwesomeIcon icon={faComments} size={20} color="#124A2A" />
            </Pressable>
            <ProfileNavButton />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <ScrollView
          ref={listRef}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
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

            <Text style={styles.brandName}>News And Sites</Text>
          </View>

          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder="Search news and sites"
          />

          {/* Filters */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {filters.map((filter) => (
              <Pressable
                key={filter}
                onPress={() => setActiveFilter(filter)}
                style={[
                  styles.filterButton,
                  activeFilter === filter && styles.activeFilterButton,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    activeFilter === filter && styles.activeFilterText,
                  ]}
                >
                  {filter}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* News heading */}
          <Text style={styles.latestTitle}>
            {activeFilter === "All" ? "News And Sites" : activeFilter}
          </Text>

          {(activeFilter === "All" ||
            activeFilter === "Nearby Dumping Sites" ||
            activeFilter === "Nearby Facilities" ||
            activeFilter === "Sites") && (
              <View style={styles.locationNotice}>
                <Text style={styles.locationNoticeText}>
                  {locationMessage}
                </Text>
                {!userLocation && !isGettingLocation && (
                  <Pressable
                    onPress={retryLocation}
                    accessibilityRole="button"
                    accessibilityLabel="Enable location for nearby sites"
                    style={styles.locationAction}
                  >
                    <Text style={styles.retryText}>Try location</Text>
                  </Pressable>
                )}
              </View>
            )}

          {(activeFilter === "All" || activeFilter === "Nearby Facilities") && (
            <View style={styles.facilitiesSection}>
              <Text style={styles.facilitiesHeading}>
                Nearby waste facilities
              </Text>
              <Text style={styles.facilitiesAttribution}>
                {isGooglePlacesConfigured()
                  ? "Google Places · OpenStreetMap data © OpenStreetMap contributors · within 25 km"
                  : "OpenStreetMap data © OpenStreetMap contributors · within 25 km. Configure a Google Places for business listings."}
              </Text>
              {nearbyFacilitiesError && (
                <Text style={styles.facilitiesError}>
                  Some facility sources could not be loaded:{" "}
                  {nearbyFacilitiesError}
                </Text>
              )}
              {isNearbyFacilitiesLoading && (
                <View style={styles.facilitiesLoading}>
                  <ActivityIndicator color="#36B86B" />
                  <Text style={styles.facilitiesStatus}>
                    Searching near your location...
                  </Text>
                </View>
              )}
              {!isNearbyFacilitiesLoading &&
                nearbyFacilities.length === 0 &&
                !nearbyFacilitiesError && (
                  <Text style={styles.facilitiesStatus}>
                    {userLocation
                      ? "No mapped landfills, recycling centres, waste disposal sites or transfer stations found within 25 km."
                      : "Allow location access to find nearby waste facilities."}
                  </Text>
                )}
              {nearbyFacilitiesError && (
                <Pressable
                  onPress={retryNearbyFacilities}
                  accessibilityRole="button"
                >
                  <Text style={styles.retryText}>Retry facility search</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* News and reported-site cards */}
          <View style={styles.newsList}>
            {filteredItems.map((item) =>
              item.kind === "facility" ? (
                <Pressable
                  key={`facility-${item.id}`}
                  style={styles.facilityCard}
                  onPress={() => void openFacilityMap(item.facility)}
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${item.facility.name} in maps`}
                >
                  <View style={styles.facilityCardHeader}>
                    <Text style={styles.facilityName} numberOfLines={2}>
                      {item.facility.name}
                    </Text>
                    <Text style={styles.facilityDistance}>
                      {item.facility.distanceKm.toFixed(1)} km
                    </Text>
                  </View>
                  <View style={styles.facilityCategoryBadge}>
                    <Text style={styles.facilityCategory}>
                      {item.facility.category}
                    </Text>
                  </View>
                  {item.facility.address && (
                    <Text style={styles.facilityDetail}>
                      {item.facility.address}
                    </Text>
                  )}
                  {item.facility.phoneNumber && (
                    <Text style={styles.facilityDetail}>
                      {item.facility.phoneNumber}
                    </Text>
                  )}
                  {item.facility.rating !== null && (
                    <Text style={styles.facilityDetail}>
                      Rating: {item.facility.rating.toFixed(1)} / 5
                    </Text>
                  )}
                  <Text style={styles.facilitySource}>
                    Source: {item.facility.source} · Open in maps
                  </Text>
                </Pressable>
              ) : item.kind === "news" ? (
                <Pressable
                  key={`news-${item.id}`}
                  style={styles.newsCard}
                  onPress={() => setSelectedArticle(item.article)}
                  accessibilityRole="button"
                >
                  <View style={styles.newsCardText}>
                    <Text style={styles.newsTitle} numberOfLines={3}>
                      {item.title}
                    </Text>
                    <Text style={styles.newsTime}>
                      {formatRelativeTime(item.publishedAt)}
                    </Text>
                    <View style={styles.categoryBadge}>
                      <Text style={styles.categoryText}>
                        News article · {item.category}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.newsImage}>
                    {item.imageUrl ? (
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={styles.articleImage}
                        resizeMode="cover"
                      />
                    ) : null}
                  </View>
                </Pressable>
              ) : (
                <View key={`site-${item.id}`} style={styles.newsCard}>
                  <View style={styles.newsCardText}>
                    <Text style={styles.newsTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.newsTime}>
                      {formatRelativeTime(item.publishedAt)}
                    </Text>
                    <Text style={styles.siteDistance}>
                      {item.distanceKm === null
                        ? "Distance unavailable"
                        : `${item.distanceKm.toFixed(1)} km away`}
                    </Text>
                    <View style={styles.siteCategoryBadge}>
                      <Text style={styles.categoryText}>{item.category}</Text>
                    </View>
                    <Text style={styles.siteDescription} numberOfLines={3}>
                      {item.story}
                    </Text>
                  </View>
                  <View style={styles.newsImage}>
                    <Image
                      source={
                        item.imageUrl
                          ? { uri: item.imageUrl }
                          : require("../../assets/images/dumpingsite.jpeg")
                      }
                      style={styles.articleImage}
                    />
                  </View>
                </View>
              ),
            )}
          </View>

          {activeFilter !== "Nearby Facilities" &&
            (isArticlesLoading || areSitesLoading) ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator color="#36B86B" />
            </View>
          ) : activeFilter !== "Nearby Facilities" &&
            (articlesError || sitesError) ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>
                {
                  [
                    articlesError ? `News feed: ${articlesError}` : null,
                    sitesError ? `Reported sites: ${sitesError}` : null,
                  ]
                    .filter(Boolean)
                    .join(" ")
                }
              </Text>
              <Pressable
                onPress={retryFeeds}
                accessibilityRole="button"
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : activeFilter !== "Nearby Facilities" ? (
            filteredItems.length === 0 && (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>
                  {activeFilter === "Nearby Dumping Sites" ||
                    activeFilter === "Sites"
                    ? userLocation
                      ? "No reported dumping sites found nearby."
                      : "No recent reported dumping sites are available."
                    : activeFilter === "All"
                      ? "No local news articles or reported sites are available yet."
                      : "No local news available for this category."}
                </Text>
              </View>
            )
          ) : null}
        </ScrollView>

        {/* Bottom Navigation */}
        <View style={styles.bottomNav}>
          <Pressable
            onPress={() => router.push("/home")}
            accessibilityLabel="Go to Home"
          >
            <FontAwesomeIcon icon={faHome} size={20} color="#124A2A" />
          </Pressable>

          <Pressable
            onPress={showAllNews}
            accessibilityLabel="View News And Sites"
          >
            <FontAwesomeIcon icon={faNewspaper} size={20} color="#36B86B" />
          </Pressable>

          <Pressable
            style={styles.addButton}
            onPress={() => router.push("/reportdumping")}
            accessibilityLabel="Report dumping site"
          >
            <Text style={styles.addButtonText}>+</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/community")}
            accessibilityLabel="Open community messages"
          >
            <FontAwesomeIcon icon={faUsers} size={20} color="#124A2A" />
          </Pressable>
          <ProfileNavButton />
        </View>
      </View>
    </SafeAreaView>
  );
}

function calculateDistanceKm(
  latitude: number,
  longitude: number,
  targetLatitude: number,
  targetLongitude: number,
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(targetLatitude - latitude);
  const longitudeDifference = radians(targetLongitude - longitude);
  const calculation =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(latitude)) *
    Math.cos(radians(targetLatitude)) *
    Math.sin(longitudeDifference / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(calculation), Math.sqrt(1 - calculation));
}

function formatReportStatus(status: string): string {
  if (status === "pending_verification") return "pending verification";
  return status.replace(/_/g, " ");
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
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 110,
  },

  articleContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 110,
  },

  /* Header */
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 22,
  },

  backButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },

  logoMark: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#36B86B",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  logo: { width: 38, height: 38, resizeMode: "contain" },
  backIcon: {
    color: "#17201A",
    fontSize: 32,
    lineHeight: 32,
    marginRight: 8,
  },

  logoText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  brandName: {
    flexShrink: 1,
    fontSize: 19,
    fontWeight: "700",
    color: "#17201A",
  },

  /* Filters */
  filterRow: {
    gap: 8,
    paddingBottom: 18,
  },

  filterButton: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: "#E8EDE9",
  },

  activeFilterButton: {
    backgroundColor: "#36B86B",
  },

  filterText: {
    fontSize: 13,
    color: "#4D554F",
    fontWeight: "600",
  },

  activeFilterText: {
    color: "#FFFFFF",
  },

  latestTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#17201A",
    marginBottom: 14,
  },
  locationNotice: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },
  locationNoticeText: {
    flex: 1,
    color: "#68706A",
    fontSize: 12,
    lineHeight: 17,
  },
  locationAction: { paddingVertical: 4, paddingLeft: 8 },
  facilitiesSection: {
    gap: 10,
    marginBottom: 20,
  },
  facilitiesHeading: {
    color: "#17201A",
    fontSize: 18,
    fontWeight: "700",
  },
  facilitiesAttribution: {
    color: "#68706A",
    fontSize: 11,
    lineHeight: 16,
  },
  facilitiesError: {
    color: "#9B3B2E",
    fontSize: 12,
    lineHeight: 17,
  },
  facilitiesLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  facilitiesStatus: {
    color: "#68706A",
    fontSize: 13,
    lineHeight: 18,
  },
  facilityCard: {
    borderRadius: 16,
    backgroundColor: "#EAF4ED",
    borderWidth: 1,
    borderColor: "#D3E5D8",
    padding: 14,
    gap: 7,
  },
  facilityCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  facilityName: {
    flex: 1,
    color: "#17201A",
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
  },
  facilityDistance: {
    color: "#267747",
    fontSize: 12,
    fontWeight: "700",
  },
  facilityCategoryBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#3E6475",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  facilityCategory: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  facilityDetail: {
    color: "#4D554F",
    fontSize: 12,
    lineHeight: 17,
  },
  facilitySource: {
    color: "#267747",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },

  /* News cards */
  newsList: {
    gap: 12,
  },

  newsCard: {
    minHeight: 135,
    borderRadius: 18,
    backgroundColor: "#e6e6e6",
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    overflow: "hidden",
  },

  newsCardText: {
    flex: 1,
    paddingRight: 12,
  },

  newsTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: "#17201A",
    marginBottom: 9,
  },

  newsTime: {
    fontSize: 12,
    color: "#68706A",
    marginBottom: 10,
  },

  categoryBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#36B86B",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  siteCategoryBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#3E6475",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    marginBottom: 8,
  },
  siteDistance: {
    color: "#4D554F",
    fontSize: 12,
    marginBottom: 8,
  },
  siteDescription: {
    color: "#4D554F",
    fontSize: 12,
    lineHeight: 17,
  },

  categoryText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },

  newsImage: {
    width: 105,
    height: 105,
    borderRadius: 14,
    backgroundColor: "#B9C8BD",
    alignItems: "center",
    justifyContent: "center",
  },

  articleImage: {
    width: "100%",
    height: "100%",
    borderRadius: 15,
  },

  imagePlaceholder: {
    color: "#FFFFFF",
    fontSize: 12,
  },

  emptyContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },

  emptyText: {
    color: "#68706A",
    fontSize: 14,
  },

  retryText: {
    color: "#36B86B",
    fontSize: 14,
    fontWeight: "600",
    marginTop: 10,
  },

  /* Full article */
  fullArticle: {
    backgroundColor: "#DDF5E6",
    borderRadius: 20,
    padding: 18,
  },

  articleImageLarge: {
    height: 190,
    width: "100%",
    borderRadius: 15,
    backgroundColor: "#B9C8BD",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },

  fullArticleTitle: {
    fontSize: 24,
    lineHeight: 31,
    fontWeight: "800",
    color: "#17201A",
    marginBottom: 8,
  },

  fullArticleTime: {
    fontSize: 12,
    color: "#68706A",
    marginBottom: 18,
  },

  articleDivider: {
    height: 1,
    backgroundColor: "#B8D7C2",
    marginBottom: 18,
  },

  storyText: {
    fontSize: 15,
    lineHeight: 25,
    color: "#27332B",
    marginBottom: 18,
  },
  /* Bottom navigation */
  bottomNav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    minHeight: 68,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E2E6E3",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 12,
  },

  addButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#68706A',
    alignItems: 'center',
    justifyContent: 'center'
  },

  addButtonText: { color: '#17201A', fontSize: 28, fontWeight: '300', lineHeight: 30 },


articleSource: {
  color: "#4D554F",
  fontSize: 12,
  fontWeight: "600",
  marginBottom: 8,
},

originalArticleLink: {
  color: "#267747",
  fontSize: 14,
  fontWeight: "700",
  marginBottom: 8,
},

providerAttribution: {
  color: "#68706A",
  fontSize: 11,
  marginBottom: 12,
},

});
