export type ImagePurpose = "product-image" | "store-logo";

export type RootStackParamList = {
  Home: undefined;
  Product: { productId: string };
  Profile: undefined;
  Admin: undefined;
};
