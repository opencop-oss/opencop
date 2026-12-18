// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Overlays
export { BaseDialog, DialogContainerContext } from "./overlays/BaseDialog.tsx";
export { ConfirmDialog } from "./overlays/ConfirmDialog.tsx";
export { FormDialog } from "./overlays/FormDialog.tsx";
export { DialogActions } from "./overlays/DialogActions.tsx";
export { OcDialogHeader } from "./overlays/OcDialogHeader.tsx";
export { WizardDialogActions } from "./overlays/WizardDialogActions.tsx";
export { OcTooltip } from "./overlays/OcTooltip.tsx";
export type { OcTooltipProps } from "./overlays/OcTooltip.tsx";
export { ScopeIndicator } from "./data/ScopeIndicator.tsx";
export type { ScopeIndicatorProps, ScopeIndicatorScope } from "./data/ScopeIndicator.tsx";
export { LabelDialog } from "./overlays/LabelDialog.tsx";
export type { LabelDialogProps, LabelDialogText } from "./overlays/LabelDialog.tsx";
export { ActionsMenu } from "./overlays/ActionsMenu.tsx";
export type { ActionsMenuItem, ActionsMenuProps } from "./overlays/ActionsMenu.tsx";

// Forms
export { LabeledInput } from "./forms/LabeledInput.tsx";
export type { LabeledInputProps } from "./forms/LabeledInput.tsx";
export { CodeInput } from "./forms/CodeInput.tsx";
export type { CodeInputProps } from "./forms/CodeInput.tsx";
export { FavoriteToggle } from "./forms/FavoriteToggle.tsx";
export type { FavoriteToggleLabels, FavoriteToggleProps } from "./forms/FavoriteToggle.tsx";
export { OcCombobox } from "./forms/OcCombobox.tsx";
export type { OcComboboxItem } from "./forms/OcCombobox.tsx";
export { OcGroupCombobox, UNGROUPED_GROUP_ID } from "./forms/OcGroupCombobox.tsx";
export type { OcGroupComboboxItem } from "./forms/OcGroupCombobox.tsx";
export { OcRecentsComboBox } from "./forms/OcRecentsCombobox.tsx";
export type { OcRecentsComboboxItem, OcRecentsComboboxProps } from "./forms/OcRecentsCombobox.tsx";
export { OcSelect } from "./forms/OcSelect.tsx";
export { SortDirectionIcon } from "./data/SortDirectionIcon.tsx";
export type { SortDirection } from "./data/SortDirectionIcon.tsx";
export type { OcSelectItem, SelectGroup } from "./forms/OcSelect.tsx";
export { OcSlider } from "./forms/OcSlider.tsx";
export { OcInputGroup } from "./forms/OcInputGroup.tsx";
export { OcInputLabel } from "./forms/OcInputLabel.tsx";
export { OcSwatch } from "./forms/OcSwatch.tsx";
export { FieldButton } from "./forms/FieldButton.tsx";
export type { FieldButtonProps } from "./forms/FieldButton.tsx";
export { FilterInput } from "./forms/FilterInput.tsx";
export { OcSwitch } from "./forms/OcSwitch.tsx";
export type { OcSwitchProps } from "./forms/OcSwitch.tsx";
export { PanelField } from "./forms/PanelField.tsx";
export { PANEL_FIELD_INSET, panelLabelProps } from "./forms/panel-field.const.ts";
export type { PanelFieldProps } from "./forms/PanelField.tsx";
export { OcTag } from "./forms/OcTag.tsx";
export { OcTagList } from "./forms/OcTagList.tsx";
export type { OcTagListProps } from "./forms/OcTagList.tsx";
export { DefaultCheckbox } from "./forms/DefaultCheckbox.tsx";
export type { DefaultCheckboxProps } from "./forms/DefaultCheckbox.tsx";
export { OcDateTimePicker } from "./forms/OcDateTimePicker.tsx";
export { DateRangePicker } from "./forms/DateRangePicker.tsx";
export type { DateRangePickerProps } from "./forms/DateRangePicker.tsx";
export { formatRangeBounds } from "./forms/date-range-picker.util.ts";
export { OptionColorPicker } from "./forms/OptionColorPicker.tsx";
export { OcColorPicker } from "./forms/OcColorPicker.tsx";
export type { OcColorPickerProps } from "./forms/OcColorPicker.tsx";
export { SettingsPopover } from "./forms/SettingsPopover.tsx";
export { LayerOpacityControl } from "./forms/LayerOpacityControl.tsx";
export type { LayerOpacityControlProps } from "./forms/LayerOpacityControl.tsx";
export { useOvertype } from "./forms/use-overtype.hook.ts";
export { useCreatableCombobox } from "./forms/use-creatable-combobox.hook.ts";
export { InfoTooltip } from "./forms/InfoTooltip.tsx";
export type { InfoTooltipProps } from "./forms/InfoTooltip.tsx";

export { CoordFormatSelect } from "./forms/CoordFormatSelect.tsx";
export type { CoordFormatSelectProps } from "./forms/CoordFormatSelect.tsx";
export { CoordinateInputField } from "./forms/CoordinateInputField.tsx";
export type { CoordinateInputFieldProps } from "./forms/CoordinateInputField.tsx";
export { useCoordinateInput } from "./forms/use-coordinate-input.hook.ts";
export { CopyButton } from "./forms/CopyButton.tsx";
export type { CopyButtonProps } from "./forms/CopyButton.tsx";

// Preferences
export {
    DisplayPreferencesProvider,
    useDisplayPreferences,
} from "./preferences/DisplayPreferencesContext.tsx";
export type { DisplayPreferences } from "./preferences/DisplayPreferencesContext.tsx";

// Navigation
export { Breadcrumbs } from "./navigation/Breadcrumbs.tsx";
export type { OcBreadcrumbItem } from "./navigation/Breadcrumbs.tsx";
export { OcTabSelect } from "./navigation/OcTabSelect.tsx";
export { OcPagination } from "./navigation/OcPagination.tsx";

// Typography
export { AccentHeading } from "./typography/AccentHeading.tsx";
export { SearchHighlight } from "./typography/SearchHighlight.tsx";
export type { SearchHighlightProps } from "./typography/SearchHighlight.tsx";
export { PanelSectionHeading } from "./typography/PanelSectionHeading.tsx";
export { ActiveHeading } from "./typography/ActiveHeading.tsx";
export { BoxedHeading } from "./typography/BoxedHeading.tsx";
export { TacticalHeading } from "./typography/TacticalHeading.tsx";
export { TacticalText } from "./typography/TacticalText.tsx";
export { Divider } from "./typography/Divider.tsx";

export { CollapsibleSections, Section } from "./typography/Section.tsx";
export { COLLAPSIBLE_SECTION_LIST_CSS } from "./typography/section.const.ts";
export type { SectionProps } from "./typography/Section.tsx";

// Data
export { DataTable } from "./data/DataTable.tsx";
export { SearchInput } from "./data/SearchInput.tsx";
export { ResourceTable } from "./data/ResourceTable.tsx";
export { ColumnPicker } from "./data/ColumnPicker.tsx";
export type { ColumnPickerItem, ColumnPickerProps } from "./data/ColumnPicker.tsx";
export type {
    ResourceTableProps,
    ToolbarAction,
    ToolbarMenuItem,
    ResourceTableToolbar,
} from "./data/ResourceTable.tsx";
export { OC_FILTER_FNS } from "./data/oc-filter-fns.util.ts";
export {
    usernameColumn,
    nameColumn,
    groupNameColumn,
    roleColumn,
    clickableRoleColumn,
} from "./data/table-columns.util.tsx";
export type { RoleColumnOption } from "./data/table-columns.util.tsx";
export { ResourceTypeBadge } from "./data/ResourceTypeBadge.tsx";
export type { ResourceTypeBadgeProps } from "./data/ResourceTypeBadge.tsx";
export { ResourceTypeFilterTab } from "./data/ResourceTypeFilterTab.tsx";
export type {
    ResourceTypeFilterTabProps,
    ResourceTypeFilterOption,
} from "./data/ResourceTypeFilterTab.tsx";
export { DetailTable } from "./data/DetailTable.tsx";
export { INPUT_TEXT_INSET } from "./theme/input-text-inset.ts";
export type { DetailTableRow, DetailTableProps } from "./data/DetailTable.tsx";
export { JsonTreeView } from "./data/JsonTreeView.tsx";
export { VirtualList } from "./data/VirtualList.tsx";
export type { VirtualListProps } from "./data/VirtualList.tsx";
export { SortableLayerEntry } from "./data/SortableLayerEntry.tsx";
export type { SortableLayerEntryProps } from "./data/SortableLayerEntry.tsx";
export { SortableLayerList } from "./data/SortableLayerList.tsx";
export type { SortableLayerListProps } from "./data/SortableLayerList.tsx";
export { ColumnFilterBuilder } from "./data/ColumnFilterBuilder.tsx";
export type { ColumnFilterBuilderProps, FilterableColumn } from "./data/ColumnFilterBuilder.tsx";
export { toFilterableColumns } from "./data/column-filter.util.ts";
export type {
    ColumnFilterDef,
    ColumnFilterType,
    ColumnFilterEnumOption,
    ActiveColumnFilterValue,
    ColumnFilterOperator,
    ColumnStringOperator,
    ColumnEnumOperator,
    ColumnNumericOperator,
    ColumnBooleanOperator,
    ColumnDateOperator,
} from "./data/column-filter.model.ts";
export { OcStat } from "./data/OcStat.tsx";
export { ArchivedBadge } from "./data/ArchivedBadge.tsx";
export { RingBuffer, higherIsBetter, lowerIsBetter } from "./data/stat.util.ts";
export { TypeColorLabel } from "./data/TypeColorLabel.tsx";
export type { TypeColorLabelProps } from "./data/TypeColorLabel.tsx";
export { TYPE_PALETTE } from "./data/type-colors.const.ts";
export type { TypePaletteKey } from "./data/type-colors.const.ts";
export { OcTreeView } from "./data/OcTreeView.tsx";
export { SearchableTree } from "./data/SearchableTree.tsx";
export type { SearchableTreeProps } from "./data/SearchableTree.tsx";
export type {
    SearchableTreeGroup,
    SearchableTreeNode,
    TreeSearch,
} from "./data/searchable-tree.util.ts";
export { TreeSearchBar } from "./data/TreeSearchBar.tsx";
export { EMPTY_TREE_SEARCH } from "./data/searchable-tree.util.ts";
export type { TreeSearchBarLabels, TreeSearchBarProps } from "./data/TreeSearchBar.tsx";
export { useDebouncedTreeSearch } from "./data/use-debounced-tree-search.hook.ts";
export type { DebouncedTreeSearch } from "./data/use-debounced-tree-search.hook.ts";
export { HistoryGrid } from "./data/HistoryGrid.tsx";
export type { HistoryGridProps } from "./data/HistoryGrid.tsx";
export { HistoryTile } from "./data/HistoryTile.tsx";
export type { HistoryTileAction, HistoryTileProps, HistoryTileView } from "./data/HistoryTile.tsx";
export { RecentsGrid } from "./data/RecentsGrid.tsx";
export type { RecentsGridLabels, RecentsGridProps } from "./data/RecentsGrid.tsx";
export { FavoritesGrid } from "./data/FavoritesGrid.tsx";
export type { FavoritesGridLabels, FavoritesGridProps } from "./data/FavoritesGrid.tsx";
export { createHistoryStore } from "./data/history.store.ts";
export type {
    HistoryActions,
    HistoryItem,
    HistoryState,
    HistoryStore,
    HistoryStoreOptions,
    NewHistoryItem,
} from "./data/history.store.ts";

export { DrawerSectionHeader } from "./data/DrawerSectionHeader.tsx";
export type { DrawerSectionHeaderProps } from "./data/DrawerSectionHeader.tsx";
export { FieldGroups } from "./data/FieldGroups.tsx";
export type { FieldGroup, FieldGroupsProps } from "./data/FieldGroups.tsx";
export { FieldSection } from "./data/FieldSection.tsx";
export type { FieldSectionProps } from "./data/FieldSection.tsx";

// Data — filter rules: the generic predicate language and builder; fields come from the provider.
export {
    FilterRulesBuilder,
    type FilterRulesBuilderHandle,
    type FilterRulesBuilderProps,
    type FilterRulesFormValues,
} from "./data/FilterRules/FilterRulesBuilder.tsx";
export { PredicateSummary } from "./data/FilterRules/PredicateSummary.tsx";
export { PredicateField } from "./data/FilterRules/PredicateField.tsx";
export {
    FilterFieldsProvider,
    useFilterFields,
    type FilterFields,
} from "./data/FilterRules/FilterFieldsContext.tsx";
export {
    defaultPredicateDraft,
    MASK_WILDCARD,
    operators,
    predicateDraftSchema,
    type Filter,
    type FilterCombinator,
    type FilterDraft,
    type FilterError,
    type MatchesMaskPredicate,
    type Predicate,
    type PredicateDraft,
    type PredicateOperator,
    type PredicateValueError,
    type SubstringInPredicate,
    type SubstringInPredicateDraft,
} from "./data/FilterRules/predicate.model.ts";
export {
    draftFromFilter,
    isInertUnderAll,
    parseFilter,
    resolveFilter,
    retargetDraftToField,
    type FilterField,
    type FilterFieldLabel,
    type FilterValueEditorProps,
    type ParseFilterResult,
    type ResolvedRow,
} from "./data/FilterRules/filter-field.model.ts";
export {
    summarizePredicate,
    type PredicateSummaryValue,
} from "./data/FilterRules/predicate-summary.util.ts";

// Re-exports from TanStack Table for consumer convenience
export { createColumnHelper } from "@tanstack/react-table";
export type {
    ColumnDef,
    ColumnFiltersState,
    OnChangeFn,
    RowSelectionState,
} from "@tanstack/react-table";

// Charts
export { Histogram } from "./charts/Histogram/Histogram.tsx";
export type {
    HistogramProps,
    HistogramBucket,
    HistogramChunkRange,
    HistogramSourceSeries,
} from "./charts/Histogram/histogram.types.ts";
export {
    CHUNK_STATUS,
    HISTOGRAM_METRIC,
    DEFAULT_SOURCE_COLOR,
    GAP_COLOR,
    HISTOGRAM_SOURCE_COLORS,
} from "./charts/Histogram/histogram.constants.ts";
export type {
    HistogramChunkStatus,
    HistogramMetric,
} from "./charts/Histogram/histogram.constants.ts";
export { SeriesSwatch } from "./charts/Histogram/SeriesSwatch.tsx";
export type { SeriesSwatchVariant } from "./charts/Histogram/SeriesSwatch.tsx";

// Surfaces
export { DrawerSideNavLayout } from "./surfaces/DrawerSideNavLayout.tsx";
export { useDrawerPanelHeading } from "./surfaces/use-drawer-panel-heading.hook.ts";
export type {
    DrawerSideNavLayoutProps,
    DrawerSideNavSection,
} from "./surfaces/DrawerSideNavLayout.tsx";
export { SideDrawer } from "./surfaces/SideDrawer.tsx";
export { ResizeHandle } from "./surfaces/ResizeHandle.tsx";
export { computeFlexSizes } from "./surfaces/resize.util.ts";
export type { ResizeHandleProps } from "./surfaces/ResizeHandle.tsx";
export { PanelCard } from "./surfaces/PanelCard.tsx";
export type { PanelCardProps } from "./surfaces/PanelCard.tsx";
export { PanelSectionHeader } from "./surfaces/PanelSectionHeader.tsx";
export { CollapsiblePanelSection } from "./surfaces/CollapsiblePanelSection.tsx";
export type { CollapsiblePanelSectionProps } from "./surfaces/CollapsiblePanelSection.tsx";
export type { PanelSectionHeaderProps } from "./surfaces/PanelSectionHeader.tsx";
export { PanelHeader } from "./surfaces/PanelHeader.tsx";
export type { PanelHeaderBack, PanelHeaderProps } from "./surfaces/PanelHeader.tsx";
export { PanelSearch, PanelSearchRow } from "./surfaces/PanelSearch.tsx";
export type { PanelSearchProps, PanelSearchRowProps } from "./surfaces/PanelSearch.tsx";
export { PanelSections } from "./surfaces/PanelSections.tsx";
export type { PanelSection, PanelSectionsProps } from "./surfaces/PanelSections.tsx";
export { Hub } from "./surfaces/Hub.tsx";
export { HubCard } from "./surfaces/HubCard.tsx";
export { OcScrollArea } from "./surfaces/OcScrollArea.tsx";
export { Glow } from "./surfaces/Glow.tsx";
export { Panel } from "./surfaces/Panel.tsx";
export { PopoverPanel } from "./surfaces/PopoverPanel.tsx";
export { scrollbarStyles } from "./surfaces/scrollbar.util.ts";
export { OcSquare, OcCircle } from "./surfaces/Shapes.tsx";
export { OverflowContainer } from "./surfaces/OverflowContainer.tsx";
export { useOverflowCount } from "./surfaces/use-overflow-count.hook.ts";
export { AffiliationFrameIcon } from "./surfaces/AffiliationFrameIcon.tsx";
export type { AffiliationFrame } from "./surfaces/AffiliationFrameIcon.tsx";
export { COLLAPSED_PANEL_HEIGHT, ToolEditorShell } from "./surfaces/ToolEditorShell.tsx";
export type { ToolEditorShellLabels, ToolEditorShellProps } from "./surfaces/ToolEditorShell.tsx";

export { EntityIconBox } from "./surfaces/EntityIconBox.tsx";
export { OverflowPopover } from "./surfaces/OverflowPopover.tsx";

// Media
export { FileTypeIcon } from "./media/FileTypeIcon.tsx";
export { Logo } from "./media/Logo.tsx";
export {
    createThumbnail,
    THUMBNAIL_MAX_DIMENSION,
    THUMBNAIL_FORMAT,
    THUMBNAIL_QUALITY,
} from "./media/create-thumbnail.util.ts";

export { cachedImage, CACHED_IMAGE_LIMIT } from "./media/cached-image.util.ts";

// Buttons
export { RefreshButton } from "./buttons/RefreshButton.tsx";
export { DeleteIconButton } from "./buttons/DeleteIconButton.tsx";
export type { DeleteIconButtonProps } from "./buttons/DeleteIconButton.tsx";
export { EditIconButton } from "./buttons/EditIconButton.tsx";
export type { EditIconButtonProps } from "./buttons/EditIconButton.tsx";
export { VisibilityToggle } from "./buttons/VisibilityToggle.tsx";
export type { VisibilityToggleProps } from "./buttons/VisibilityToggle.tsx";
export { ActionButton } from "./buttons/ActionButton.tsx";
export { GlassButton } from "./buttons/GlassButton.tsx";
export { OcIconButton } from "./buttons/OcIconButton.tsx";

// Feedback
export { StatusBox } from "./feedback/StatusBox.tsx";
export { NoResults } from "./feedback/NoResults.tsx";
export { PanelHint } from "./feedback/PanelHint.tsx";
export { PanelLoading } from "./feedback/PanelLoading.tsx";
export type { NoResultsProps } from "./feedback/NoResults.tsx";
export { ActiveDot } from "./feedback/ActiveDot.tsx";
export type { ActiveDotProps } from "./feedback/ActiveDot.tsx";

// Theme
export {
    ColorModeProvider,
    useColorMode,
    useColorModeValue,
    ColorModeIcon,
    ColorModeButton,
    LightMode,
    DarkMode,
} from "./theme/ColorMode.tsx";
export type { ColorMode, UseColorModeReturn } from "./theme/ColorMode.tsx";
export { getDefaultTransition } from "./theme/transition.ts";
export { OcThemeProvider } from "./theme/OcThemeProvider.tsx";
export { system as ocSystem } from "./theme/theme.ts";
/** Raw theme config for dev tooling (the /themes showcase); its shape is not a supported contract. */
export { themeConfig as ocThemeConfig } from "./theme/theme.ts";

// Icons
export { Trash, Broadcast, Edit } from "./icons/icons.tsx";
export { CrosshairIcon } from "./icons/CrosshairIcon.tsx";
export type { CrosshairIconProps } from "./icons/CrosshairIcon.tsx";
export { addHostFormatters } from "./i18n/host-formatters.util.ts";
export { uiTranslations } from "./i18n/translations.ts";
