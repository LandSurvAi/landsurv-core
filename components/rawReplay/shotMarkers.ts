import type { RawObservation } from '../../services/rawReplay/types';

export type ShotMarkerShape = 'stake' | 'x';

/**
 * Stakeout observations are physically staked in the replay. Every other
 * recorded shot (topo/sideshot, traverse, GNSS, boundary) is a painted X on
 * the ground plane. The raw observation kind is the source of truth; the
 * marker style never changes the stored survey.
 */
export const shotMarkerShape = (
  observation: Pick<RawObservation, 'kind'>,
): ShotMarkerShape => (observation.kind === 'stakeout' ? 'stake' : 'x');
