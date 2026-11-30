import * as Linking from "expo-linking";
import { Alert, Share } from "react-native";

async function shareMessage(title: string, message: string): Promise<void> {
  try {
    await Share.share({ title, message });
  } catch (error) {
    Alert.alert(
      "Could not share",
      error instanceof Error ? error.message : "Please try again.",
    );
  }
}

/**
 * Shares a specific campaign using a deep link containing its campaign ID.
 */
export async function shareCampaign(campaign: {
  id: string;
  title: string;
  location?: string | null;
}): Promise<void> {
  const campaignUrl = Linking.createURL("/previewcampaign", {
    queryParams: { campaignId: campaign.id },
  });

  const place = campaign.location ? ` at ${campaign.location}` : "";

  await shareMessage(
    campaign.title,
    `Help clean up${place}. Support the ${campaign.title} campaign on CleanMyStreet: ${campaignUrl}`,
  );
}

/**
 * Shares the featured Musgrave Road campaign.
 * Kept for compatibility with screens that still use this function.
 */
export async function shareFeaturedCampaign(): Promise<void> {
  const campaignUrl = Linking.createURL("/previewcampaign");

  await shareMessage(
    "Musgrave Rd Cleanup",
    `Help clean up Musgrave Rd near the Botanic Gardens. Support the campaign on CleanMyStreet: ${campaignUrl}`,
  );
}
