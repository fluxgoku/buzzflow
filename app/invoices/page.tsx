
"use client";

import { useState } from "react";

type Invoice = {
  id: number;
  invoiceNo: string;
  customer: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: "Paid" | "Pending" | "Overdue";
};

const initialInvoices: Invoice[] = [
  {
    id: 1,
    invoiceNo: "INV-001",
    customer: "Rahul Sharma",
    amount: 15000,
    issueDate: "2026-12-01",
    dueDate: "2026-12-10",
    status: "Paid",
  },
  {
    id: 2,
    invoiceNo: "INV-002",
    customer: "Priya Verma",
    amount: 8500,
    issueDate: "2026-12-05",
    dueDate: "2026-12-25",
    status: "Pending",
  },
  {
    id: 3,
    invoiceNo: "INV-003",
    customer: "Aman Gupta",
    amount: 12000,
    issueDate: "2026-11-10",
    dueDate: "2026-11-20",
    status: "Overdue",
  },
];

const emptyForm = {
  customer: "",
  amount: "",
  issueDate: "",
  dueDate: "",
  status: "Pending" as Invoice["status"],
};

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>(initialInvoices);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);

  const filteredInvoices = invoices.filter(
    (invoice) =>
      invoice.invoiceNo.toLowerCase().includes(search.toLowerCase()) ||
      invoice.customer.toLowerCase().includes(search.toLowerCase())
  );

  const totalAmount = invoices.reduce(
    (sum, invoice) => sum + invoice.amount,
    0
  );

  const paidAmount = invoices
    .filter((invoice) => invoice.status === "Paid")
    .reduce((sum, invoice) => sum + invoice.amount, 0);

  const pendingAmount = invoices
    .filter((invoice) => invoice.status === "Pending")
    .reduce((sum, invoice) => sum + invoice.amount, 0);

  const overdueAmount = invoices
    .filter((invoice) => invoice.status === "Overdue")
    .reduce((sum, invoice) => sum + invoice.amount, 0);

  function openAddForm() {
    setEditingId(null);
    setForm({
      ...emptyForm,
      issueDate: new Date().toISOString().split("T")[0],
    });
    setShowForm(true);
  }

  function openEditForm(invoice: Invoice) {
    setEditingId(invoice.id);
    setForm({
      customer: invoice.customer,
      amount: String(invoice.amount),
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!form.customer || !form.amount || !form.issueDate || !form.dueDate) {
      return;
    }

    if (Number(form.amount) <= 0) {
      alert("Please enter a valid amount.");
      return;
    }

    if (editingId !== null) {
      setInvoices((previous) =>
        previous.map((invoice) =>
          invoice.id === editingId
            ? {
                ...invoice,
                ...form,
                amount: Number(form.amount),
              }
            : invoice
        )
      );
    } else {
      const newInvoice: Invoice = {
        id: Date.now(),
        invoiceNo: `INV-${String(invoices.length + 1).padStart(3, "0")}`,
        ...form,
        amount: Number(form.amount),
      };

      setInvoices((previous) => [newInvoice, ...previous]);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function deleteInvoice(id: number) {
    if (window.confirm("Are you sure you want to delete this invoice?")) {
      setInvoices((previous) =>
        previous.filter((invoice) => invoice.id !== id)
      );
    }
  }

  const statusStyle = (status: Invoice["status"]) => {
    if (status === "Paid") return "bg-green-100 text-green-700";
    if (status === "Overdue") return "bg-red-100 text-red-700";
    return "bg-yellow-100 text-yellow-700";
  };

  return (
    <main className="min-h-screen bg-[#f7f8fc] p-6 md:p-10">
      <div className="mx-auto max-w-7xl">
        <button
          onClick={() => (window.location.href = "/")}
          className="mb-5 flex items-center gap-2 text-sm font-semibold text-[#6658e8] hover:text-[#5749d5]"
        >
          ← Back to Dashboard
        </button>

        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Invoices</h1>
            <p className="mt-2 text-gray-500">
              Create, manage and track your business invoices.
            </p>
          </div>

          <button
            onClick={openAddForm}
            className="rounded-xl bg-[#6658e8] px-5 py-3 font-semibold text-white shadow-sm hover:bg-[#5749d5]"
          >
            + Create Invoice
          </button>
        </div>

        <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { title: "Total Invoices", value: invoices.length, color: "text-gray-900", prefix: "" },
            { title: "Total Amount", value: totalAmount, color: "text-gray-900", prefix: "₹" },
            { title: "Paid Amount", value: paidAmount, color: "text-green-600", prefix: "₹" },
            { title: "Pending Amount", value: pendingAmount + overdueAmount, color: "text-orange-600", prefix: "₹" },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm"
            >
              <p className="text-sm text-gray-500">{item.title}</p>
              <h2 className={`mt-3 text-2xl font-bold ${item.color}`}>
                {item.prefix}
                {item.value.toLocaleString("en-IN")}
              </h2>
            </div>
          ))}
        </div>

        <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                All Invoices
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Manage all your invoices in one place.
              </p>
            </div>

            <input
              type="text"
              placeholder="Search invoice or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#6658e8] sm:max-w-xs"
            />
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[750px] text-left">
              <thead>
                <tr className="border-b border-gray-100 text-sm text-gray-500">
                  <th className="px-4 py-4 font-medium">Invoice</th>
                  <th className="px-4 py-4 font-medium">Customer</th>
                  <th className="px-4 py-4 font-medium">Amount</th>
                  <th className="px-4 py-4 font-medium">Issue Date</th>
                  <th className="px-4 py-4 font-medium">Due Date</th>
                  <th className="px-4 py-4 font-medium">Status</th>
                  <th className="px-4 py-4 font-medium">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredInvoices.map((invoice) => (
                  <tr
                    key={invoice.id}
                    className="border-b border-gray-50 text-sm hover:bg-gray-50"
                  >
                    <td className="px-4 py-5 font-semibold text-[#6658e8]">
                      {invoice.invoiceNo}
                    </td>
                    <td className="px-4 py-5 font-medium text-gray-800">
                      {invoice.customer}
                    </td>
                    <td className="px-4 py-5 font-semibold text-gray-900">
                      ₹{invoice.amount.toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-5 text-gray-500">
                      {invoice.issueDate}
                    </td>
                    <td className="px-4 py-5 text-gray-500">
                      {invoice.dueDate}
                    </td>
                    <td className="px-4 py-5">
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(invoice.status)}`}
                      >
                        {invoice.status}
                      </span>
                    </td>
                    <td className="px-4 py-5">
                      <div className="flex gap-3">
                        <button
                          onClick={() => openEditForm(invoice)}
                          className="font-semibold text-[#6658e8] hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => deleteInvoice(invoice.id)}
                          className="font-semibold text-red-500 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredInvoices.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-gray-500"
                    >
                      No invoices found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
            <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900">
                  {editingId !== null ? "Edit Invoice" : "Create Invoice"}
                </h2>
                <button
                  onClick={() => setShowForm(false)}
                  className="text-2xl text-gray-400 hover:text-gray-700"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Customer
                  </label>
                  <select
                    required
                    value={form.customer}
                    onChange={(e) =>
                      setForm({ ...form, customer: e.target.value })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  >
                    <option value="">Select a customer</option>
                    <option value="Rahul Sharma">Rahul Sharma</option>
                    <option value="Priya Verma">Priya Verma</option>
                    <option value="Aman Gupta">Aman Gupta</option>
                    <option value="Neha Kapoor">Neha Kapoor</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Invoice Amount (₹)
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    placeholder="Enter amount"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-gray-700">
                      Issue Date
                    </label>
                    <input
                      required
                      type="date"
                      value={form.issueDate}
                      onChange={(e) =>
                        setForm({ ...form, issueDate: e.target.value })
                      }
                      className="w-full rounded-xl border border-gray-200 px-3 py-3 outline-none focus:border-[#6658e8]"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold text-gray-700">
                      Due Date
                    </label>
                    <input
                      required
                      type="date"
                      value={form.dueDate}
                      onChange={(e) =>
                        setForm({ ...form, dueDate: e.target.value })
                      }
                      className="w-full rounded-xl border border-gray-200 px-3 py-3 outline-none focus:border-[#6658e8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Payment Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as Invoice["status"],
                      })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Paid">Paid</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                </div>

                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="w-1/2 rounded-xl border border-gray-200 py-3 font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-1/2 rounded-xl bg-[#6658e8] py-3 font-semibold text-white hover:bg-[#5749d5]"
                  >
                    {editingId !== null ? "Save Changes" : "Create Invoice"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
