export const records = (globalThis.__muiCliRecords ??= []);

export const rootShouldForwardProp = (prop) => !['ownerState', 'theme', 'sx', 'as', 'classes'].includes(prop);
export const slotShouldForwardProp = (prop) => !['ownerState', 'theme', 'sx', 'as'].includes(prop);

export default function styled(tag, options = {}) {
  return (...styles) => {
    const record = { name: options.name, slot: options.slot, tag, styles, overridesResolver: options.overridesResolver };
    records.push(record);
    const Recorded = () => null;
    Recorded.displayName = `${options.name ?? 'Anonymous'}${options.slot ?? ''}`;
    Recorded.recorded = record;
    return Recorded;
  };
}
