import { usersSchema } from './schemas/users-schema'
import { liveSchemas } from './schemas/revision'

export const schemas = [usersSchema, ...liveSchemas]
