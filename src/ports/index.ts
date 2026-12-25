import type {
  AuthIdentity,
  BodyCompReport,
  FoodItem,
  PhotoEstimate,
  WearableSample,
} from '../domain/types';

export interface StoragePort {
  load<T>(key: string): Promise<T | null>;
  save<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  clearAll(): Promise<void>;
}

export interface FoodDataProvider {
  searchFood(query: string, customItems: FoodItem[]): Promise<FoodItem[]>;
  lookupBarcode(barcode: string, customItems: FoodItem[]): Promise<FoodItem | null>;
}

export interface VisionEstimator {
  estimateMealFromPhoto(fileName: string, note?: string): Promise<PhotoEstimate>;
}

export interface ReportParser {
  parseBodyCompReport(input: {
    device: BodyCompReport['device'];
    date: string;
    weightKg: number;
    bodyFatPct: number;
    skeletalMuscleKg: number;
    visceralFatLevel?: number;
    rawImageRef?: string;
  }): BodyCompReport;
}

export interface WearableProvider {
  providerName: WearableSample['provider'];
  syncRecentSamples(todayDate: string): Promise<WearableSample[]>;
}

export interface AuthProvider {
  signIn(
    provider: AuthIdentity['provider'],
    email?: string
  ): Promise<{ identity: AuthIdentity; sessionToken: string }>;
}
