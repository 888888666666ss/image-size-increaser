import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import GuidePage from "./GuidePage";
import SizeTargetPage from "./SizeTargetPage";
import ContactPage from "./ContactPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundsPage from "./RefundsPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/increase-image-size-to-50-kb/": SizeTargetPage,
  "/increase-image-size-to-200-kb/": SizeTargetPage,
  "/increase-image-size-to-100-kb/": GuidePage,
  "/increase-image-size-without-changing-dimensions/": GuidePage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refunds/": RefundsPage,
  "/terms/": TermsPage,
};

