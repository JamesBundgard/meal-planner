import Dexie from 'dexie'

/** TEMPORARY: whether this browser has data of the previous version. Only looks at the name, and reads and changes nothing. */
export const hasOldData = async (): Promise<boolean> => (await Dexie.getDatabaseNames()).includes('meal-planner-2')
