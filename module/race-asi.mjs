import { canImproveForRace, hasTakenAsi, raceAsi, restrictsAsi, withRaceBonus } from "./race-asi-rules.mjs";

export function registerRaceAsiHooks({ AbilityScoreImprovementAdvancement }) {
  const proto = AbilityScoreImprovementAdvancement.prototype;
  const canImprove = proto.canImprove;
  const apply = proto.apply;

  proto.canImprove = function(ability) {
    if ( !canImprove.call(this, ability) ) return false;
    if ( !restrictsAsi(this.item) || (this.item.type === "race" && !this.configuration.points) ) return true;
    return canImproveForRace(raceAsi(this.actor), ability);
  };

  proto.apply = function(level, data, options) {
    const asi = (this.item.type === "class") ? raceAsi(this.actor) : null;
    const takingAsi = (data?.type === "asi") && !foundry.utils.isEmpty(data.assignments);
    if ( asi?.bonus && takingAsi && !hasTakenAsi(this.actor, this) ) {
      data = { ...data, assignments: withRaceBonus(asi, data.assignments) };
    }
    return apply.call(this, level, data, options);
  };
}
