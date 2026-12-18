/**
 * Compact Response Formatter
 * Reduces response size for LLM context windows by selecting only essential fields
 * per entity type and providing pagination metadata.
 */

export type EntityType = 'tickets' | 'companies' | 'contacts' | 'projects' | 'tasks' | 'resources' | 'billingItems' | 'billingItemApprovalLevels' | 'timeEntries' | 'ticketCharges';

/** Only these tools actually support offset-style continuation. */
export const PAGED_SEARCH_TOOLS: Record<string, { pageSize: number; maxPage?: number }> = {
  autotask_search_tickets: { pageSize: 500, maxPage: 50 },
  autotask_search_contacts: { pageSize: 200, maxPage: 50 },
  autotask_search_projects: { pageSize: 100, maxPage: 50 },
  autotask_search_resources: { pageSize: 500, maxPage: 50 },
  autotask_search_companies: { pageSize: 200 },
  autotask_search_tasks: { pageSize: 100 },
};

export interface CompactResponse {
  summary: {
    returned: number;
    hasMore: boolean;
    page: number;
    pageSize: number;
    hint?: string;
  };
  items: Record<string, any>[];
}

/**
 * Fields to include in compact responses, per entity type.
 * These are the minimum fields needed for identification and triage.
 */
const SUMMARY_FIELDS: Record<EntityType, string[]> = {
  tickets: ['id', 'ticketNumber', 'title', 'status', 'priority', 'companyID', 'assignedResourceID', 'assignedResourceRoleID', 'createDate', 'dueDateTime'],
  ticketCharges: ['id', 'ticketID', 'name', 'description', 'chargeType', 'unitQuantity', 'unitPrice', 'unitCost', 'billableToAccount', 'datePurchased', 'productID', 'billingCodeID', 'status'],
  companies: ['id', 'companyName', 'isActive', 'phone', 'city', 'state'],
  contacts: ['id', 'firstName', 'lastName', 'emailAddress', 'companyID'],
  projects: ['id', 'projectName', 'status', 'companyID', 'projectLeadResourceID', 'startDate', 'endDate'],
  tasks: ['id', 'title', 'status', 'projectID', 'assignedResourceID', 'percentComplete'],
  resources: ['id', 'firstName', 'lastName', 'email', 'isActive'],
  billingItems: ['id', 'itemName', 'companyID', 'ticketID', 'projectID', 'postedDate', 'totalAmount', 'invoiceID', 'billingItemType'],
  billingItemApprovalLevels: ['id', 'timeEntryID', 'approvalLevel', 'approvalResourceID', 'approvalDateTime'],
  timeEntries: ['id', 'resourceID', 'roleID', 'ticketID', 'taskID', 'dateWorked', 'hoursWorked', 'summaryNotes'],
};

/**
 * Pick only the summary fields from an item, inlining any _enhanced names.
 */
function pickSummaryFields(item: Record<string, any>, entityType: EntityType): Record<string, any> {
  const fields = SUMMARY_FIELDS[entityType];
  const compact: Record<string, any> = {};

  for (const field of fields) {
    if (item[field] !== undefined && item[field] !== null) {
      compact[field] = item[field];
    }
  }

  // Inline _enhanced names directly into the item (no separate _enhanced object)
  if (item._enhanced) {
    if (item._enhanced.companyName) {
      compact.company = item._enhanced.companyName;
    }
    if (item._enhanced.assignedResourceName) {
      compact.assignedTo = item._enhanced.assignedResourceName;
    }
    if (item._enhanced.resourceName) {
      compact.resourceName = item._enhanced.resourceName;
    }
  }

  return compact;
}

/**
 * Format a list of items into a compact response with pagination metadata.
 */
export function formatCompactResponse(
  items: Record<string, any>[],
  entityType: EntityType,
  options: { page?: number; pageSize?: number; totalFetched?: number; paginationSupported?: boolean; maxPage?: number }
): CompactResponse {
  const page = options.page || 1;
  const pageSize = options.pageSize || 25;
  const atBudget = options.maxPage !== undefined && page >= options.maxPage;
  const hasMore = items.length >= pageSize && !atBudget;

  const compactItems = items.map(item => pickSummaryFields(item, entityType));

  const hint = atBudget && items.length >= pageSize
    ? 'Pagination budget reached. Narrow the query to retrieve deeper results.'
    : hasMore
      ? options.paginationSupported === false
        ? 'Result limit reached. Narrow the query or increase pageSize within the tool limit.'
        : `Use page:${page + 1} with the same filters and pageSize for more results.`
      : undefined;

  return {
    summary: {
      returned: compactItems.length,
      hasMore,
      page,
      pageSize,
      ...(hint && { hint }),
    },
    items: compactItems,
  };
}

/**
 * Exact supported search names: the autotask prefix itself contains "task",
 * and ticket charges must not inherit ticket summary fields.
 * Keep detection and compact eligibility on the same explicit mapping.
 */
const COMPACT_SEARCH_ENTITY_TYPES = new Map<string, EntityType>([
  ['autotask_search_tickets', 'tickets'],
  ['autotask_search_companies', 'companies'],
  ['autotask_search_contacts', 'contacts'],
  ['autotask_search_projects', 'projects'],
  ['autotask_search_tasks', 'tasks'],
  ['autotask_search_resources', 'resources'],
  ['autotask_search_billing_items', 'billingItems'],
  ['autotask_search_billing_item_approval_levels', 'billingItemApprovalLevels'],
  ['autotask_search_time_entries', 'timeEntries'],
  ['autotask_search_ticket_charges', 'ticketCharges'],
]);

/** Detect the entity type of a supported compact search tool. */
export function detectEntityType(toolName: string): EntityType | null {
  return COMPACT_SEARCH_ENTITY_TYPES.get(toolName) ?? null;
}

/** List of search tool names that should use compact formatting. */
export const COMPACT_SEARCH_TOOLS = new Set(COMPACT_SEARCH_ENTITY_TYPES.keys());
