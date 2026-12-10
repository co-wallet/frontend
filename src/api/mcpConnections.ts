import { apiClient } from './client'

export interface MCPConnection {
  id: string
  name: string
  scope: 'read'
  createdAt: string
  revokedAt: string | null
}

interface CreatedMCPConnection extends MCPConnection {
  token: string
}

const connectionsPath = '/users/me/mcp-connections'

export const mcpConnectionsApi = {
  list: async (signal?: AbortSignal): Promise<MCPConnection[]> => {
    const { data } = await apiClient.get<MCPConnection[]>(connectionsPath, { signal })
    return data
  },

  create: async (name: string): Promise<CreatedMCPConnection> => {
    const { data } = await apiClient.post<CreatedMCPConnection>(connectionsPath, { name, scope: 'read' })
    return data
  },

  revoke: async (id: string): Promise<void> => {
    await apiClient.delete(`${connectionsPath}/${encodeURIComponent(id)}`)
  },
}
