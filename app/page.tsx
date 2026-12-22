
"use client";

import { useState } from "react";

const navigation = [
  { name: "Overview", icon: "◫" },
  { name: "Customers", icon: "♙" },
  { name: "Invoices", icon: "▤" },
  { name: "Payments", icon: "↗" },
  { name: "Meetings", icon: "▦" },
  { name: "Tasks", icon: "☑" },
  { name: "Analytics", icon: "▥" },
];

export default function Home() {
  const [active, setActive] = useState("Overview");

  return (
    <div className="min-h-screen bg-[#f7f8fc] text-[#202438] md:flex">

      {/* Sidebar */}
      <aside className="w-full md:w-[245px] bg-white border-r border-[#eceef3] md:min-h-screen md:fixed md:inset-y-0 flex flex-col">

        <div className="h-[76px] flex items-center px-7 border-b border-[#eceef3]">
          <div className="w-9 h-9 rounded-xl bg-[#6658e8] flex items-center justify-center text-white font-bold text-xl">
            B
          </div>
          <span className="ml-3 text-xl font-bold tracking-tight">
            Buzz<span className="text-[#6658e8]">Flow</span>
          </span>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold tracking-widest text-gray-400 mb-3">
            WORKSPACE
          </p>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#f7f6ff] border border-[#eeecff]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#e4e0ff] text-[#6658e8] flex items-center justify-center font-bold">
                A
              </div>
              <div>
                <p className="text-sm font-semibold">My Business</p>
                <p className="text-xs text-gray-400">Free workspace</p>
              </div>
            </div>
            <span className="text-gray-400">⌄</span>
          </div>
        </div>

        <nav className="px-4 flex-1">
          <p className="text-[11px] font-semibold tracking-widest text-gray-400 px-3 mb-3">
            MENU
          </p>

          {navigation.map((item) => (
            <button
              key={item.name}
              onClick={() => {
                if (item.name === "Customers") {
                  window.location.href = "/customers";
                } else if (item.name === "Invoices") {
                  window.location.href = "/invoices";
                } else if (item.name === "Payments") {
                  window.location.href = "/payments";
                } else if (item.name === "Meetings") {
                  window.location.href = "/meetings";
                } else if (item.name === "Tasks") {
                  window.location.href = "/tasks";
                } else {
                  setActive(item.name);
                }
              }}
              className={`w-full flex items-center gap-3 px-3 py-3 mb-1 rounded-xl text-sm transition ${
                active === item.name
                  ? "bg-[#6658e8] text-white shadow-md shadow-purple-200"
                  : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              <span className="text-lg w-5">{item.icon}</span>
              {item.name}
            </button>
          ))}

          <p className="text-[11px] font-semibold tracking-widest text-gray-400 px-3 mt-8 mb-3">
            WORKFLOW
          </p>

          <button
            onClick={() => setActive("Automation")}
            className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm ${
              active === "Automation"
                ? "bg-[#6658e8] text-white"
                : "text-gray-500 hover:bg-gray-50"
            }`}
          >
            <span className="text-lg w-5">⚡</span>
            Automation
          </button>

          <button
            onClick={() => setActive("AI Assistant")}
            className={`w-full flex items-center gap-3 px-3 py-3 mt-1 rounded-xl text-sm ${
              active === "AI Assistant"
                ? "bg-[#6658e8] text-white"
                : "text-gray-500 hover:bg-gray-50"
            }`}
          >
            <span className="text-lg w-5">✧</span>
            AI Assistant
          </button>
        </nav>

        <div className="p-4 border-t border-[#eceef3]">
          <button
            onClick={() => setActive("Settings")}
            className="w-full flex items-center gap-3 p-3 rounded-xl text-sm text-gray-500 hover:bg-gray-50"
          >
            <span>⚙</span> Settings
          </button>
          <div className="flex items-center gap-3 px-3 py-3 mt-2">
            <div className="w-9 h-9 rounded-full bg-[#e8e5ff] flex items-center justify-center text-[#6658e8] font-bold">
              A
            </div>
            <div>
              <p className="text-sm font-semibold">Admin User</p>
              <p className="text-xs text-gray-400">Workspace Owner</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:ml-[245px] min-w-0">

        {/* Topbar */}
        <header className="h-[76px] bg-white border-b border-[#eceef3] px-5 md:px-9 flex items-center justify-between sticky top-0 z-10">
          <div>
            <h2 className="font-semibold text-lg">{active}</h2>
            <p className="text-xs text-gray-400 hidden sm:block">
              Business management workspace
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button className="w-10 h-10 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50">
              ♧
            </button>
            <div className="w-9 h-9 rounded-full bg-[#6658e8] text-white flex items-center justify-center font-semibold text-sm">
              A
            </div>
          </div>
        </header>

        {/* Dashboard */}
        <div className="p-5 md:p-9 max-w-[1500px] mx-auto">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <h1 className="text-2xl md:text-[28px] font-bold tracking-tight">
                Good afternoon, Admin 👋
              </h1>
              <p className="text-sm text-gray-400 mt-2">
                Here's what's happening with your business today.
              </p>
            </div>

            <button className="bg-[#6658e8] text-white px-5 py-3 rounded-xl text-sm font-semibold hover:bg-[#5749d5] transition shadow-lg shadow-purple-100">
              + Create new
            </button>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-7">

            {[
              { label: "Total Customers", value: "248", change: "+12.5%", icon: "♙", color: "bg-blue-50 text-blue-600" },
              { label: "Total Invoices", value: "86", change: "+8.2%", icon: "▤", color: "bg-purple-50 text-purple-600" },
              { label: "Payments Received", value: "₹2,48,500", change: "+18.4%", icon: "↗", color: "bg-green-50 text-green-600" },
              { label: "Pending Payments", value: "₹42,800", change: "12 invoices", icon: "◷", color: "bg-orange-50 text-orange-600" },
            ].map((stat) => (
              <div key={stat.label} className="bg-white p-5 rounded-2xl border border-[#eceef3] hover:shadow-md transition">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">{stat.label}</p>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${stat.color}`}>
                    {stat.icon}
                  </div>
                </div>
                <h2 className="text-2xl font-bold mt-5 tracking-tight">
                  {stat.value}
                </h2>
                <p className="text-xs text-green-600 mt-2 font-medium">
                  {stat.change}
                </p>
              </div>
            ))}
          </div>

          {/* Middle section */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mb-7">

            {/* Revenue chart */}
            <div className="xl:col-span-2 bg-white rounded-2xl border border-[#eceef3] p-6">
              <div className="flex items-center justify-between mb-7">
                <div>
                  <h3 className="font-bold text-base">Business Overview</h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Payment collection overview
                  </p>
                </div>
                <select className="text-xs border border-gray-200 rounded-lg p-2 outline-none text-gray-500 bg-white">
                  <option>Last 7 days</option>
                  <option>Last 30 days</option>
                  <option>Last 12 months</option>
                </select>
              </div>

              <div className="flex items-end justify-between h-[190px] gap-3 px-2">
                {[40, 65, 48, 85, 58, 95, 72].map((height, i) => (
                  <div key={i} className="flex-1 flex flex-col justify-end items-center h-full gap-2">
                    <div
                      className="w-full max-w-[48px] bg-[#7669eb] rounded-t-lg hover:bg-[#5749d5] transition"
                      style={{ height: `${height}%` }}
                    />
                    <span className="text-[11px] text-gray-400">
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Reminders */}
            <div className="bg-white rounded-2xl border border-[#eceef3] p-6">
              <h3 className="font-bold">Upcoming Reminders</h3>
              <p className="text-xs text-gray-400 mt-1 mb-6">
                Important things to remember
              </p>

              {[
                { title: "Invoice payment due", detail: "Acme Solutions", time: "Today", color: "bg-orange-100 text-orange-600" },
                { title: "Client meeting", detail: "Rahul Sharma", time: "Tomorrow", color: "bg-blue-100 text-blue-600" },
                { title: "Project deadline", detail: "Website redesign", time: "Dec 25", color: "bg-purple-100 text-purple-600" },
              ].map((item) => (
                <div key={item.title} className="flex gap-3 mb-5">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${item.color}`}>
                    ◷
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-gray-400 mt-1">{item.detail}</p>
                  </div>
                  <span className="text-[11px] text-gray-400 whitespace-nowrap">
                    {item.time}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom section */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">

            {/* Recent invoices */}
            <div className="bg-white rounded-2xl border border-[#eceef3] p-6">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h3 className="font-bold">Recent Invoices</h3>
                  <p className="text-xs text-gray-400 mt-1">Latest billing activity</p>
                </div>
                <button
                  onClick={() => window.location.href = "/invoices"}
                  className="text-xs font-semibold text-[#6658e8]"
                >
                  View all →
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[11px] text-gray-400 border-b border-gray-100">
                      <th className="pb-3 font-medium">CUSTOMER</th>
                      <th className="pb-3 font-medium">AMOUNT</th>
                      <th className="pb-3 font-medium">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {[
                      ["Acme Solutions", "₹12,500", "Paid"],
                      ["Rahul Sharma", "₹8,000", "Pending"],
                      ["Bright Studio", "₹15,000", "Paid"],
                      ["TechWorks", "₹7,300", "Overdue"],
                    ].map((row) => (
                      <tr key={row[0]} className="border-b border-gray-50">
                        <td className="py-4 font-medium whitespace-nowrap">{row[0]}</td>
                        <td className="py-4 text-gray-500">{row[1]}</td>
                        <td className="py-4">
                          <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                            row[2] === "Paid"
                              ? "bg-green-50 text-green-600"
                              : row[2] === "Pending"
                              ? "bg-orange-50 text-orange-600"
                              : "bg-red-50 text-red-600"
                          }`}>
                            {row[2]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tasks */}
            <div className="bg-white rounded-2xl border border-[#eceef3] p-6">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h3 className="font-bold">My Tasks</h3>
                  <p className="text-xs text-gray-400 mt-1">Your daily priorities</p>
                </div>
                <button
                  onClick={() => window.location.href = "/tasks"}
                  className="text-xs font-semibold text-[#6658e8]"
                >
                  View all →
                </button>
              </div>

              {[
                { title: "Follow up with Acme Solutions", done: false },
                { title: "Prepare monthly invoice report", done: true },
                { title: "Schedule client meeting", done: false },
                { title: "Review pending payments", done: false },
              ].map((task) => (
                <div key={task.title} className="flex items-center gap-3 py-4 border-b border-gray-50">
                  <input
                    type="checkbox"
                    defaultChecked={task.done}
                    className="w-4 h-4 accent-[#6658e8]"
                  />
                  <span className={`text-sm ${task.done ? "line-through text-gray-400" : "text-gray-700"}`}>
                    {task.title}
                  </span>
                </div>
              ))}

              <div className="mt-5 p-4 rounded-xl bg-[#f7f6ff] flex items-center gap-3">
                <span className="text-2xl text-[#6658e8]">✧</span>
                <div>
                  <p className="text-sm font-semibold">BuzzFlow AI</p>
                  <p className="text-xs text-gray-500 mt-1">
                    Your business assistant is coming soon.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-gray-400 mt-9 pb-4">
            © 2026 BuzzFlow. Business management, made simpler.
          </p>

        </div>
      </main>
    </div>
  );
}
