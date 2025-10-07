import React, { useState, useEffect } from "react";
import { BarChart3, Users, Clock, MessageSquare } from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8001';

const Dashboard = () => {
  const [stats, setStats] = useState({
    totalSessions: 0,
    activeSessions: 0,
    averageSessionTime: '0m',
    totalMessages: 0
  });

  useEffect(() => {
    // In a real app, you would fetch dashboard stats from the API
    // For demo purposes, we'll use mock data
    setStats({
      totalSessions: 42,
      activeSessions: 3,
      averageSessionTime: '4m 30s',
      totalMessages: 128
    });
  }, []);

  const StatCard = ({ icon: Icon, title, value, color = "blue" }) => (
    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-l-blue-500">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
        </div>
        <div className={`p-3 bg-${color}-100 rounded-full`}>
          <Icon className={`w-6 h-6 text-${color}-600`} />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Voice Support Dashboard
          </h1>
          <p className="text-gray-600">
            Monitor your AI customer support performance and analytics
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <StatCard
            icon={Users}
            title="Total Sessions"
            value={stats.totalSessions}
            color="blue"
          />
          <StatCard
            icon={BarChart3}
            title="Active Sessions"
            value={stats.activeSessions}
            color="green"
          />
          <StatCard
            icon={Clock}
            title="Avg. Session Time"
            value={stats.averageSessionTime}
            color="yellow"
          />
          <StatCard
            icon={MessageSquare}
            title="Total Messages"
            value={stats.totalMessages}
            color="purple"
          />
        </div>

        {/* Recent Sessions */}
        <div className="bg-white rounded-lg shadow-md">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">Recent Sessions</h2>
          </div>
          <div className="p-6">
            <div className="text-center text-gray-500 py-8">
              <BarChart3 size={48} className="mx-auto mb-2 text-gray-300" />
              <p>Session analytics and logs would appear here</p>
              <p className="text-sm mt-2">Connect to a real database to see live data</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;