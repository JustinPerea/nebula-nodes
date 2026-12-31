import type { ModelNodeDefinition } from '../types';
import { AUTO, isKeylessRoute, isKeySet, providerChoice, providerLabel, routeById, routesOf, routeSwitch } from './directRoute';

/** The .nebula import summary's provider lines: each route-table node set
 * to a provider none of whose keys is set here, or on Auto with no key for
 * any of its providers. The values and the choice are kept as saved (a
 * shared graph never resets them); the card's chip shows the stop. */
export function providerKeyWarnings(
  nodes: readonly { id: string; data: { definitionId: string; label?: string; params?: Record<string, unknown> } }[],
  definitions: Readonly<Record<string, ModelNodeDefinition>>,
  apiKeys: Readonly<Record<string, string | undefined>>,
): string[] {
  const warnings: string[] = [];
  for (const node of nodes) {
    const definition = definitions[node.data.definitionId];
    if (!definition || !routeSwitch(definition)) continue;
    const params = node.data.params ?? {};
    const name = `"${node.data.label || definition.displayName}" (${node.id})`;
    const choice = providerChoice(params);
    const route = choice === AUTO ? undefined : routeById(definition, choice);
    if (route) {
      const planRow = route.plan === 'only' || (route.plan === 'optional' && params._kreaAuth === 'mcp');
      if (!planRow && !isKeylessRoute(route) && !route.keys.some((key) => isKeySet(apiKeys, key))) {
        warnings.push(`${name} is set to ${providerLabel(route.provider)}, which you have no key for.`);
      }
    } else if (choice === AUTO && !routesOf(definition).some((spec) => isKeylessRoute(spec)
      || spec.keys.some((key) => isKeySet(apiKeys, key)))) {
      warnings.push(`${name} is on Auto, and none of its providers has a key here.`);
    }
  }
  return warnings;
}

/** What Load graph says after an import: nodes whose provider has no key here,
 * or null. What the load changed is its own notice (UpdateNotice). */
export function importNote(...args: Parameters<typeof providerKeyWarnings>): string | null {
  const warnings = providerKeyWarnings(...args);
  return warnings.length > 0 ? `Imported.\nSet to a provider you have no key for:\n${warnings.map((line) => `• ${line}`).join('\n')}`
    + '\nAdd the key in Settings, or pick another provider on the node.' : null;
}
