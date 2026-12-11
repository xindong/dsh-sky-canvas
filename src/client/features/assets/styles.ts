export const assetButton =
  "sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:border-0 sky:rounded-[5px] sky:text-xs sky:cursor-pointer sky:disabled:cursor-default";

export const iconButton = `${assetButton} sky:px-2.5 sky:bg-transparent sky:text-foreground sky:enabled:hover:bg-muted sky:disabled:opacity-40`;

export const primaryAssetButton = `${assetButton} sky:px-2.5 sky:enabled:bg-primary sky:enabled:text-primary-foreground sky:enabled:hover:bg-primary/90 sky:disabled:bg-muted sky:disabled:text-secondary`;

export const dangerAssetButton = `${assetButton} sky:px-2.5 sky:bg-transparent sky:text-danger sky:enabled:hover:bg-muted sky:disabled:text-tertiary`;
