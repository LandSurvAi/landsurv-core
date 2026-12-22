import React from 'react';
import type { ExportSelection } from '../../types.ts';

export type ExportGroupKey = 'pointLists' | 'boundaries' | 'centerlines' | 'surfaces';

/** Maps a content-tree group to its key in ExportSelection. */
export const EXPORT_GROUP_SELECTION_KEY: Record<ExportGroupKey, keyof ExportSelection> = {
  pointLists: 'pointListIds',
  boundaries: 'boundaryIds',
  centerlines: 'centerlineIds',
  surfaces: 'surfaceIds',
};

export interface ExportContentItem {
  id: string;
  name: string;
  /** Short count label, for example "128 pts" or "240 tri". */
  countLabel: string;
  visible: boolean;
  disabledReason?: string;
}

export interface ExportContentGroups {
  pointLists: ExportContentItem[];
  boundaries: ExportContentItem[];
  centerlines: ExportContentItem[];
  surfaces: ExportContentItem[];
}

interface ExportContentTreeProps {
  groups: ExportContentGroups;
  selection: ExportSelection;
  onToggleItem: (group: ExportGroupKey, id: string) => void;
  onSelectVisible: () => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
}

const GROUP_TITLES: Array<{ key: ExportGroupKey; title: string; unit: string }> = [
  { key: 'pointLists', title: 'Point lists', unit: 'pts' },
  { key: 'boundaries', title: 'Boundaries', unit: 'lines' },
  { key: 'centerlines', title: 'Alignments (centerlines)', unit: 'centerlines' },
  { key: 'surfaces', title: 'Surfaces (TIN)', unit: 'tri' },
];

const ExportContentTree: React.FC<ExportContentTreeProps> = ({
  groups,
  selection,
  onToggleItem,
  onSelectVisible,
  onSelectAll,
  onSelectNone,
}) => (
  <div>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
      <h4 className="text-sm font-medium text-gray-400">Content to export</h4>
      <div className="flex gap-2">
        <button type="button" onClick={onSelectVisible} className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded">
          Select visible
        </button>
        <button type="button" onClick={onSelectAll} className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded">
          Select all
        </button>
        <button type="button" onClick={onSelectNone} className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded">
          Select none
        </button>
      </div>
    </div>
    <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
      {GROUP_TITLES.map(({ key, title }) => {
        const items = groups[key];
        const selected = selection[EXPORT_GROUP_SELECTION_KEY[key]];
        return (
          <div key={key} data-testid={`export-group-${key}`}>
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">
              <span>{title}</span>
              <span>{selected.length}/{items.length} selected</span>
            </div>
            {items.length === 0 ? (
              <p className="text-xs text-gray-500">No items available.</p>
            ) : (
              <ul className="space-y-1">
                {items.map((item) => {
                  const checked = selected.includes(item.id);
                  const inputId = `export-item-${key}-${item.id}`;
                  return (
                    <li key={item.id}>
                      <label
                        htmlFor={inputId}
                        className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                          item.disabledReason ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-gray-700/60'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            id={inputId}
                            aria-label={item.name}
                            checked={checked && !item.disabledReason}
                            disabled={Boolean(item.disabledReason)}
                            onChange={() => onToggleItem(key, item.id)}
                            className="h-4 w-4 rounded bg-gray-800 border-gray-600 text-cyan-500 focus:ring-cyan-500"
                          />
                          <span className="truncate text-sm text-gray-200">{item.name}</span>
                        </span>
                        <span className="text-xs text-gray-400 whitespace-nowrap">
                          {item.disabledReason ? item.disabledReason : item.countLabel}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  </div>
);

export default ExportContentTree;
