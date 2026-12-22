// Order book tests. Exits non-zero on the first failure.

#include "orderbook.hpp"
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <thread>

using namespace hyperion;

static int failures = 0;

#define CHECK(cond)                                                       \
    do                                                                    \
    {                                                                     \
        if (!(cond))                                                      \
        {                                                                 \
            std::fprintf(stderr, "%s:%d: CHECK failed: %s\n", __FILE__, __LINE__, #cond); \
            failures++;                                                   \
        }                                                                 \
    } while (0)

static bool near(double a, double b) { return std::fabs(a - b) < 1e-9; }

static void bestBidIsHighestBid()
{
    OrderBook book;
    book.addOrder(Side::BID, 100.0, 1.0);
    book.addOrder(Side::BID, 101.0, 1.0);
    book.addOrder(Side::ASK, 102.0, 1.0);

    CHECK(near(book.getBestBid(), 101.0));
    CHECK(near(book.getSpread(), 1.0));
    CHECK(near(book.getMidPrice(), 101.5));
}

static void topBidsStartAtBestBid()
{
    OrderBook book;
    book.addOrder(Side::BID, 99.0, 1.0);
    book.addOrder(Side::BID, 101.0, 2.0);
    book.addOrder(Side::BID, 100.0, 3.0);

    auto top = book.getTopBids(2);
    CHECK(top.size() == 2);
    CHECK(near(top[0].first, 101.0) && near(top[0].second, 2.0));
    CHECK(near(top[1].first, 100.0) && near(top[1].second, 3.0));
}

static void askMatchesBestBid()
{
    OrderBook book;
    book.addOrder(Side::BID, 100.0, 1.0);
    book.addOrder(Side::BID, 101.0, 1.0);
    book.addOrder(Side::ASK, 100.0, 1.0);

    CHECK(near(book.getLastPrice(), 101.0));
    CHECK(near(book.getBestBid(), 100.0));
}

// The telemetry thread reads market data while the simulator thread writes orders
static void readersDuringWritesAreSafe()
{
    OrderBook book;
    std::atomic<bool> stop{false};

    std::thread writer([&]
    {
        unsigned seed = 1;
        std::vector<uint64_t> ids;
        while (!stop)
        {
            seed = seed * 1103515245 + 12345;
            double price = 100.0 + static_cast<double>((seed >> 16) % 200) * 0.5;
            Side side = (seed & 1) ? Side::BID : Side::ASK;
            uint64_t id = book.addOrder(side, price, 1.0);
            if (id) ids.push_back(id);
            if (ids.size() > 500)
            {
                book.cancelOrder(ids.front());
                ids.erase(ids.begin());
            }
        }
    });

    double sink = 0;
    auto until = std::chrono::steady_clock::now() + std::chrono::seconds(2);
    while (std::chrono::steady_clock::now() < until)
    {
        sink += book.getBestBid() + book.getBestAsk() + book.getSpread() + book.getMidPrice();
        sink += static_cast<double>(book.getBidLevels() + book.getAskLevels() + book.getTradeCount());
    }
    stop = true;
    writer.join();
    CHECK(std::isfinite(sink));
}

int main()
{
    bestBidIsHighestBid();
    topBidsStartAtBestBid();
    askMatchesBestBid();
    readersDuringWritesAreSafe();

    if (failures)
    {
        std::fprintf(stderr, "%d check(s) failed\n", failures);
        return EXIT_FAILURE;
    }
    std::puts("all order book tests passed");
    return EXIT_SUCCESS;
}
