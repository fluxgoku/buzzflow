
"use client";

import { useState } from "react";

type Payment = {
  id: number;
  paymentId: string;
  customer: string;
  invoice: string;
  amount: number;
  date: string;
  method: "UPI" | "Cash" | "Bank Transfer" | "Card";
  status: "Paid" | "Pending";
};

const initialPayments: Payment[] = [
  {
    id: 1,
    paymentId: "PAY-001",
    customer: "Rahul Sharma",
    invoice: "INV-001",
    amount: 15000,
    date: "2026-12-02",
    method: "UPI",
    status: "Paid",
  },
  {
    id: 2,
    paymentId: "PAY-002",
    customer: "Priya Verma",
    invoice: "INV-002",
    amount: 8500,
    date: "2026-12-05",
    method: "Bank Transfer",
    status: "Pending",
  },
  {
    id: 3,
    paymentId: "PAY-003",
    customer: "Aman Gupta",
    invoice: "INV-003",
    amount: 12000,
    date: "2026-12-08",
    method: "Card",
    status: "Paid",
  },
];

const emptyForm = {
  customer: "",
  invoice: "",
  amount: "",
  date: "",
  method: "UPI" as Payment["method"],
  status: "Paid" as Payment["status"],
};

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);

  const filteredPayments = payments.filter(
    (payment) =>
      payment.paymentId.toLowerCase().includes(search.toLowerCase()) ||
      payment.customer.toLowerCase().includes(search.toLowerCase()) ||
      payment.invoice.toLowerCase().includes(search.toLowerCase())
  );

  const totalReceived = payments
    .filter((p) => p.status === "Paid")
    .reduce((sum, p) => sum + p.amount, 0);

  const totalPending = payments
    .filter((p) => p.status === "Pending")
    .reduce((sum, p) => sum + p.amount, 0);

  function openAddForm() {
    setEditingId(null);
    setForm({
      ...emptyForm,
      date: new Date().toISOString().split("T")[0],
    });
    setShowForm(true);
  }

  function openEditForm(payment: Payment) {
    setEditingId(payment.id);
    setForm({
      customer: payment.customer,
      invoice: payment.invoice,
      amount: String(payment.amount),
      date: payment.date,
      method: payment.method,
      status: payment.status,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (Number(form.amount) <= 0) {
      alert("Please enter a valid payment amount.");
      return;
    }

    if (editingId !== null) {
      setPayments((previous) =>
        previous.map((payment) =>
          payment.id === editingId
            ? {
                ...payment,
                ...form,
                amount: Number(form.amount),
              }
            : payment
        )
      );
    } else {
      const newPayment: Payment = {
        id: Date.now(),
        paymentId: `PAY-${String(payments.length + 1).padStart(3, "0")}`,
        ...form,
        amount: Number(form.amount),
      };

      setPayments((previous) => [newPayment, ...previous]);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function deletePayment(id: number) {
    if (window.confirm("Are you sure you want to delete this payment?")) {
      setPayments((previous) =>
        previous.filter((payment) => payment.id !== id)
      );
    }
  }

  const statusStyle = (status: Payment["status"]) =>
    status === "Paid"
      ? "bg-green-100 text-green-700"
      : "bg-orange-100 text-orange-700";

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
            <h1 className="text-3xl font-bold text-gray-900">Payments</h1>
            <p className="mt-2 text-gray-500">
              Track and manage all your business payments.
            </p>
          </div>

          <button
            onClick={openAddForm}
            className="rounded-xl bg-[#6658e8] px-5 py-3 font-semibold text-white hover:bg-[#5749d5]"
          >
            + Record Payment
          </button>
        </div>

        {/* Statistics */}
        <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-3">

          {[
            {
              title: "Total Payments",
              value: payments.length.toLocaleString("en-IN"),
              color: "text-gray-900",
            },
            {
              title: "Amount Received",
              value: `₹${totalReceived.toLocaleString("en-IN")}`,
              color: "text-green-600",
            },
            {
              title: "Pending Amount",
              value: `₹${totalPending.toLocaleString("en-IN")}`,
              color: "text-orange-600",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm"
            >
              <p className="text-sm text-gray-500">{item.title}</p>
              <h2 className={`mt-3 text-2xl font-bold ${item.color}`}>
                {item.value}
              </h2>
            </div>
          ))}
        </div>

        {/* Payments Table */}
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                All Payments
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                View and manage your payment records.
              </p>
            </div>

            <input
              type="text"
              placeholder="Search payments..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#6658e8] sm:max-w-xs"
            />
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead>
                <tr className="border-b border-gray-100 text-sm text-gray-500">
                  <th className="px-4 py-4 font-medium">Payment ID</th>
                  <th className="px-4 py-4 font-medium">Customer</th>
                  <th className="px-4 py-4 font-medium">Invoice</th>
                  <th className="px-4 py-4 font-medium">Amount</th>
                  <th className="px-4 py-4 font-medium">Date</th>
                  <th className="px-4 py-4 font-medium">Method</th>
                  <th className="px-4 py-4 font-medium">Status</th>
                  <th className="px-4 py-4 font-medium">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredPayments.map((payment) => (
                  <tr
                    key={payment.id}
                    className="border-b border-gray-50 text-sm hover:bg-gray-50"
                  >
                    <td className="px-4 py-5 font-semibold text-[#6658e8]">
                      {payment.paymentId}
                    </td>

                    <td className="px-4 py-5 font-medium text-gray-800">
                      {payment.customer}
                    </td>

                    <td className="px-4 py-5 text-gray-500">
                      {payment.invoice}
                    </td>

                    <td className="px-4 py-5 font-semibold text-gray-900">
                      ₹{payment.amount.toLocaleString("en-IN")}
                    </td>

                    <td className="px-4 py-5 text-gray-500">
                      {payment.date}
                    </td>

                    <td className="px-4 py-5 text-gray-500">
                      {payment.method}
                    </td>

                    <td className="px-4 py-5">
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(payment.status)}`}
                      >
                        {payment.status}
                      </span>
                    </td>

                    <td className="px-4 py-5">
                      <div className="flex gap-3">
                        <button
                          onClick={() => openEditForm(payment)}
                          className="font-semibold text-[#6658e8] hover:underline"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => deletePayment(payment.id)}
                          className="font-semibold text-red-500 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredPayments.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-12 text-center text-gray-500"
                    >
                      No payments found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add/Edit Payment Modal */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
            <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">

              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900">
                  {editingId !== null ? "Edit Payment" : "Record Payment"}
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
                    <option value="">Select customer</option>
                    <option value="Rahul Sharma">Rahul Sharma</option>
                    <option value="Priya Verma">Priya Verma</option>
                    <option value="Aman Gupta">Aman Gupta</option>
                    <option value="Neha Kapoor">Neha Kapoor</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Invoice Number
                  </label>
                  <select
                    required
                    value={form.invoice}
                    onChange={(e) =>
                      setForm({ ...form, invoice: e.target.value })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  >
                    <option value="">Select invoice</option>
                    <option value="INV-001">INV-001</option>
                    <option value="INV-002">INV-002</option>
                    <option value="INV-003">INV-003</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Payment Amount (₹)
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

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Payment Date
                  </label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) =>
                      setForm({ ...form, date: e.target.value })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-gray-700">
                    Payment Method
                  </label>
                  <select
                    value={form.method}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        method: e.target.value as Payment["method"],
                      })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                  </select>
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
                        status: e.target.value as Payment["status"],
                      })
                    }
                    className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#6658e8]"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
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
                    {editingId !== null ? "Save Changes" : "Record Payment"}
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
