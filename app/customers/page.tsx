
"use client";

import { useState } from "react";

type Customer = {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  status: "Active" | "Inactive";
};

const initialCustomers: Customer[] = [
  { id: 1, name: "Rahul Sharma", email: "rahul@gmail.com", phone: "+91 9876543210", company: "Rahul Enterprises", status: "Active" },
  { id: 2, name: "Priya Verma", email: "priya@gmail.com", phone: "+91 9876543211", company: "Bright Studio", status: "Active" },
  { id: 3, name: "Aman Gupta", email: "aman@gmail.com", phone: "+91 9876543212", company: "TechWorks", status: "Inactive" },
  { id: 4, name: "Neha Kapoor", email: "neha@gmail.com", phone: "+91 9876543213", company: "Digital Solutions", status: "Active" },
];

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    company: "",
    status: "Active" as "Active" | "Inactive",
  });

  const filteredCustomers = customers.filter((customer) =>
    `${customer.name} ${customer.email} ${customer.company}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const openAddForm = () => {
    setEditingId(null);
    setForm({
      name: "",
      email: "",
      phone: "",
      company: "",
      status: "Active",
    });
    setShowForm(true);
  };

  const openEditForm = (customer: Customer) => {
    setEditingId(customer.id);
    setForm({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      company: customer.company,
      status: customer.status,
    });
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (editingId !== null) {
      setCustomers((previous) =>
        previous.map((customer) =>
          customer.id === editingId
            ? { ...customer, ...form }
            : customer
        )
      );
    } else {
      const newCustomer: Customer = {
        id: Date.now(),
        ...form,
      };

      setCustomers((previous) => [newCustomer, ...previous]);
    }

    setShowForm(false);
  };

  const deleteCustomer = (id: number) => {
    if (window.confirm("Are you sure you want to delete this customer?")) {
      setCustomers((previous) =>
        previous.filter((customer) => customer.id !== id)
      );
    }
  };

  const activeCount = customers.filter(
    (customer) => customer.status === "Active"
  ).length;

  return (
    <div className="min-h-screen bg-[#f7f8fc] text-[#202438]">

      {/* Header */}
      <header className="bg-white border-b border-[#eceef3] px-5 md:px-9 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">

        <div>
          <button
            onClick={() => window.location.href = "/"}
            className="text-sm font-semibold text-[#6658e8] hover:text-[#5749d5] mb-3 flex items-center gap-2"
          >
            ← Back to Dashboard
          </button>

          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="text-sm text-gray-400 mt-1">
            Manage and organize your business customers.
          </p>
        </div>

        <button
          onClick={openAddForm}
          className="bg-[#6658e8] hover:bg-[#5749d5] text-white px-5 py-3 rounded-xl text-sm font-semibold"
        >
          + Add Customer
        </button>
      </header>

      <main className="p-5 md:p-9 max-w-[1500px] mx-auto">

        {/* Statistics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-7">

          <div className="bg-white border border-[#eceef3] rounded-2xl p-5">
            <p className="text-sm text-gray-400">Total Customers</p>
            <h2 className="text-3xl font-bold mt-3">{customers.length}</h2>
          </div>

          <div className="bg-white border border-[#eceef3] rounded-2xl p-5">
            <p className="text-sm text-gray-400">Active Customers</p>
            <h2 className="text-3xl font-bold text-green-600 mt-3">
              {activeCount}
            </h2>
          </div>

          <div className="bg-white border border-[#eceef3] rounded-2xl p-5">
            <p className="text-sm text-gray-400">Inactive Customers</p>
            <h2 className="text-3xl font-bold text-orange-500 mt-3">
              {customers.length - activeCount}
            </h2>
          </div>

        </div>

        {/* Customer Table */}
        <div className="bg-white rounded-2xl border border-[#eceef3]">

          <div className="p-5 md:p-6 flex flex-col sm:flex-row gap-4 justify-between sm:items-center">
            <div>
              <h2 className="font-bold text-lg">All Customers</h2>
              <p className="text-xs text-gray-400 mt-1">
                Your customer directory
              </p>
            </div>

            <input
              type="text"
              placeholder="Search customers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#6658e8] w-full sm:w-[280px]"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">

              <thead>
                <tr className="bg-[#fafaff] border-y border-gray-100 text-[11px] text-gray-400">
                  <th className="px-6 py-4 font-semibold">CUSTOMER</th>
                  <th className="px-6 py-4 font-semibold">COMPANY</th>
                  <th className="px-6 py-4 font-semibold">PHONE</th>
                  <th className="px-6 py-4 font-semibold">STATUS</th>
                  <th className="px-6 py-4 font-semibold">ACTIONS</th>
                </tr>
              </thead>

              <tbody>
                {filteredCustomers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="border-b border-gray-50 hover:bg-gray-50/70"
                  >
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#eeeaff] text-[#6658e8] flex items-center justify-center font-bold">
                          {customer.name.charAt(0)}
                        </div>

                        <div>
                          <p className="text-sm font-semibold whitespace-nowrap">
                            {customer.name}
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {customer.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-5 text-sm text-gray-600 whitespace-nowrap">
                      {customer.company}
                    </td>

                    <td className="px-6 py-5 text-sm text-gray-600 whitespace-nowrap">
                      {customer.phone}
                    </td>

                    <td className="px-6 py-5">
                      <span
                        className={`text-xs font-semibold px-3 py-1.5 rounded-full ${
                          customer.status === "Active"
                            ? "bg-green-50 text-green-600"
                            : "bg-orange-50 text-orange-600"
                        }`}
                      >
                        {customer.status}
                      </span>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => openEditForm(customer)}
                          className="text-[#6658e8] text-sm font-semibold hover:underline"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => deleteCustomer(customer.id)}
                          className="text-red-500 text-sm font-semibold hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredCustomers.length === 0 && (
              <div className="text-center py-12 text-gray-400 text-sm">
                No customers found.
              </div>
            )}
          </div>

          <div className="p-5 text-xs text-gray-400">
            Showing {filteredCustomers.length} of {customers.length} customers
          </div>
        </div>
      </main>

      {/* Add / Edit Customer Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">

          <div className="bg-white rounded-2xl w-full max-w-[500px] p-6 shadow-2xl">

            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold">
                  {editingId !== null ? "Edit Customer" : "Add New Customer"}
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  Enter the customer information below.
                </p>
              </div>

              <button
                onClick={() => setShowForm(false)}
                className="text-gray-400 text-xl hover:text-black"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">

              {[
                { label: "Full Name", key: "name", placeholder: "Enter customer name", type: "text" },
                { label: "Email Address", key: "email", placeholder: "Enter email address", type: "email" },
                { label: "Phone Number", key: "phone", placeholder: "Enter phone number", type: "tel" },
                { label: "Company Name", key: "company", placeholder: "Enter company name", type: "text" },
              ].map((field) => (
                <div key={field.key}>
                  <label className="text-sm font-semibold block mb-2">
                    {field.label}
                  </label>

                  <input
                    required
                    type={field.type}
                    placeholder={field.placeholder}
                    value={form[field.key as keyof typeof form] as string}
                    onChange={(e) =>
                      setForm((previous) => ({
                        ...previous,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#6658e8]"
                  />
                </div>
              ))}

              <div>
                <label className="text-sm font-semibold block mb-2">
                  Customer Status
                </label>

                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((previous) => ({
                      ...previous,
                      status: e.target.value as "Active" | "Inactive",
                    }))
                  }
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#6658e8] bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 border border-gray-200 rounded-xl py-3 text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="flex-1 bg-[#6658e8] text-white rounded-xl py-3 text-sm font-semibold hover:bg-[#5749d5]"
                >
                  {editingId !== null ? "Save Changes" : "Add Customer"}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
